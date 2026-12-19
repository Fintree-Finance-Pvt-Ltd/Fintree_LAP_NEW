import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Cron } from "@nestjs/schedule";
import { DataSource, In, Repository } from "typeorm";
import { RoleCode } from "../../common/enums/role.enum";
import { verifyPassword } from "../../common/utils/hash.util";
import { AuditLog } from "../audit/entities/audit-log.entity";
import { HierarchyService } from "../hierarchy/hierarchy.service";
import { User } from "../users/entities/user.entity";
import { normalizeMobileNumber } from "../users/users.service";
import { EndWorkDto } from "./dto/end-work.dto";
import { StartWorkDto } from "./dto/start-work.dto";
import { TrackLocationDto } from "./dto/track-location.dto";
import { LapAttendance } from "./entities/lap-attendance.entity";
import { LapAttendanceLocation } from "./entities/lap-attendance-location.entity";
import {
  UnlockRequestStatus,
  UserUnlockRequest,
} from "./entities/user-unlock-request.entity";

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);
  private locationCache = new Map<string, string>();

  constructor(
    @InjectRepository(LapAttendance)
    private readonly attendanceRepo: Repository<LapAttendance>,
    @InjectRepository(LapAttendanceLocation)
    private readonly locationRepo: Repository<LapAttendanceLocation>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserUnlockRequest)
    private readonly unlockRequestRepo: Repository<UserUnlockRequest>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
    private readonly hierarchyService: HierarchyService,
    private readonly dataSource: DataSource,
  ) {}

  private cleanLocationName(name?: string | null): string {
    if (!name) return "";
    const trimmed = String(name).trim();
    if (
      trimmed.includes("° N") ||
      trimmed.includes("° E") ||
      /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(trimmed)
    ) {
      const match = trimmed.match(/\(([^)]+)\)/);
      if (match && match[1]) {
        return match[1].trim();
      }
      return "";
    }
    return trimmed;
  }

  async reverseGeocode(
    lat?: number | null,
    lng?: number | null,
    fallback?: string,
  ): Promise<string> {
    if (
      lat === null ||
      lat === undefined ||
      lng === null ||
      lng === undefined
    ) {
      return this.cleanLocationName(fallback) || "Office Workspace";
    }

    const numLat = Number(lat);
    const numLng = Number(lng);
    if (isNaN(numLat) || isNaN(numLng)) {
      return this.cleanLocationName(fallback) || "Office Workspace";
    }

    const cacheKey = `${numLat.toFixed(3)},${numLng.toFixed(3)}`;
    if (this.locationCache.has(cacheKey)) {
      return this.locationCache.get(cacheKey)!;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        numLat,
      )}&lon=${encodeURIComponent(numLng)}`;

      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "FintreeLAP-AttendanceService/1.0",
          Accept: "application/json",
        },
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = (await response.json()) as any;
        if (data) {
          const addr = data.address || {};
          const road =
            addr.road ||
            addr.pedestrian ||
            addr.suburb ||
            addr.neighbourhood ||
            "";
          const suburb =
            addr.suburb || addr.neighbourhood || addr.city_district || "";
          const city =
            addr.city || addr.town || addr.village || addr.county || "";
          const state = addr.state || "";

          const parts = [
            road,
            suburb !== road ? suburb : "",
            city,
            state,
          ].filter(Boolean);
          let placeName = parts.slice(0, 3).join(", ");

          if (!placeName && data.display_name) {
            placeName = data.display_name
              .split(",")
              .slice(0, 3)
              .join(",")
              .trim();
          }

          if (placeName) {
            this.locationCache.set(cacheKey, placeName);
            return placeName;
          }
        }
      }
    } catch (err: any) {
      this.logger.debug(
        `Reverse geocode fetch skipped for (${lat}, ${lng}): ${err?.message}`,
      );
    }

    const cleaned = this.cleanLocationName(fallback);
    return cleaned || "Office Workspace";
  }

  private getTodayDateString(dateObj: Date = new Date()): string {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(dateObj);
  }

  private formatDuration(minutes: number): string {
    if (minutes < 0) minutes = 0;
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs === 0) {
      return `${mins} min${mins === 1 ? "" : "s"}`;
    }
    return `${hrs} hr${hrs === 1 ? "" : "s"} ${mins} min${mins === 1 ? "" : "s"}`;
  }

  // Haversine formula to compute distance in KM between two coordinates
  private calculateDistanceKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371; // Earth's radius in KM
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Daily Cron at 11:55 PM (23:55 IST):
   * Auto-ends open work sessions for users who forgot to click "End Work" before midnight.
   */
  @Cron("0 55 23 * * *", {
    name: "auto-end-attendance-nightly",
    timeZone: "Asia/Kolkata",
  })
  async handleAutoEndWorkCron() {
    this.logger.log(
      "⏰ Running daily 11:55 PM IST Auto-End Attendance Cron...",
    );
    try {
      const result = await this.autoEndForgottenSessions();
      this.logger.log(
        `✅ Auto-End Attendance Cron finished. Auto-ended ${result.affectedCount} open sessions with status auto_end_work.`,
      );
    } catch (error: any) {
      this.logger.error(
        `❌ Failed during Auto-End Attendance Cron: ${error?.message || error}`,
        error?.stack,
      );
    }
  }

  /**
   * Auto-closes a single open attendance record with 10:00 PM cutoff timestamp.
   */
  async autoCloseSingleRecord(record: LapAttendance): Promise<LapAttendance> {
    if (
      !record ||
      record.status === "COMPLETED" ||
      record.status === "AUTO_END_WORK" ||
      record.status === "auto_end_work" ||
      record.status === "AUTO_ENDED" ||
      record.status === "END_WORK_HOUR"
    ) {
      return record;
    }

    const targetDateStr = record.date || this.getTodayDateString();
    // Set auto-end time to 11:55 PM (23:55:00) IST on that session's date
    const autoEndTime = new Date(`${targetDateStr}T23:55:00+05:30`);

    const startMillis = record.startTime
      ? new Date(record.startTime).getTime()
      : autoEndTime.getTime();
    const endMillis = autoEndTime.getTime();
    const diffMinutes = Math.max(
      0,
      Math.round((endMillis - startMillis) / (1000 * 60)),
    );
    const formattedDuration = this.formatDuration(diffMinutes);

    const endLat = record.currentLatitude ?? record.startLatitude ?? null;
    const endLng = record.currentLongitude ?? record.startLongitude ?? null;

    let endLoc =
      this.cleanLocationName(record.currentLocation) ||
      this.cleanLocationName(record.startLocation);
    if (endLat && endLng && (!endLoc || endLoc === "Office Workspace")) {
      endLoc = await this.reverseGeocode(
        Number(endLat),
        Number(endLng),
        endLoc || "Office Workspace",
      );
    }

    record.endTime = autoEndTime;
    record.endLocation = endLoc
      ? `${endLoc} (Auto Ended)`
      : "Office Workspace (Auto Ended at 11:55 PM)";

    if (endLat !== null) record.endLatitude = endLat;
    if (endLng !== null) record.endLongitude = endLng;

    record.totalMinutes = diffMinutes;
    record.totalHours = formattedDuration;
    record.status = "AUTO_END_WORK";
    record.updatedBy = record.userId;
    record.updatedAt = new Date();

    const saved = await this.attendanceRepo.save(record);

    await this.lockUserForMissedPunchOut(saved);

    // Save final location breadcrumb if coordinates exist
    if (endLat && endLng) {
      try {
        const finalLoc = this.locationRepo.create({
          attendanceId: record.id,
          userId: record.userId,
          latitude: endLat,
          longitude: endLng,
          locationName: record.endLocation,
          recordedAt: autoEndTime,
        });
        await this.locationRepo.save(finalLoc);
      } catch (locErr: any) {
        this.logger.warn(
          `Could not save auto-end breadcrumb for session ${record.id}: ${locErr?.message}`,
        );
      }
    }

    return saved;
  }

  /**
   * Process all open IN_PROGRESS sessions on or before target date.
   */
  async autoEndForgottenSessions(targetDate?: string) {
    const todayStr = targetDate || this.getTodayDateString();

    const openRecords = await this.attendanceRepo
      .createQueryBuilder("att")
      .where("att.status = :status", { status: "IN_PROGRESS" })
      .andWhere("att.date <= :todayStr", { todayStr })
      .getMany();

    let affectedCount = 0;
    for (const record of openRecords) {
      try {
        await this.autoCloseSingleRecord(record);
        affectedCount++;
      } catch (err: any) {
        this.logger.warn(
          `Failed to auto-end session ID ${record.id} for user ${record.userId}: ${err?.message}`,
        );
      }
    }

    return {
      message: "Auto-end check completed successfully",
      affectedCount,
    };
  }

  async getTodayStatus(userId: number) {
    const lockState = await this.checkAndEnforceMissedPunchOutLock(userId);
    const todayStr = this.getTodayDateString();
    const todayRecords = await this.attendanceRepo.find({
      where: { userId, date: todayStr },
      order: { id: "ASC" },
    });

    const now = new Date();
    const istHourStr = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }).format(now);
    const currentHour = parseInt(istHourStr, 10);
    const isAfter8AM = currentHour >= 8;

    const formatRecord = (rec: LapAttendance) => ({
      id: rec.id,
      date: rec.date,
      startTime: rec.startTime,
      startLocation:
        this.cleanLocationName(rec.startLocation) || "Office Workspace",
      startLatitude: rec.startLatitude,
      startLongitude: rec.startLongitude,
      currentLatitude: rec.currentLatitude,
      currentLongitude: rec.currentLongitude,
      currentLocation:
        this.cleanLocationName(rec.currentLocation) || "Office Workspace",
      lastTrackedAt: rec.lastTrackedAt,
      endTime: rec.endTime,
      endLocation: rec.endTime
        ? this.cleanLocationName(rec.endLocation) || "Office Workspace"
        : null,
      endLatitude: rec.endTime ? rec.endLatitude : null,
      endLongitude: rec.endTime ? rec.endLongitude : null,
      totalHours: rec.totalHours,
      totalMinutes: rec.totalMinutes,
      totalDistanceKm: rec.totalDistanceKm,
      status: rec.status,
      createdAt: rec.createdAt,
    });

    const activeRecord =
      [...todayRecords]
        .reverse()
        .find((r) => r.status === "IN_PROGRESS" && !r.endTime) ?? null;

    const latestRecord =
      todayRecords.length > 0 ? todayRecords[todayRecords.length - 1] : null;

    const todayTotalMinutes = todayRecords.reduce((sum, rec) => {
      if (typeof rec.totalMinutes === "number" && rec.totalMinutes > 0) {
        return sum + rec.totalMinutes;
      }
      if (rec.status === "IN_PROGRESS" && rec.startTime) {
        const diff = Math.max(
          0,
          Math.round((now.getTime() - new Date(rec.startTime).getTime()) / 60000),
        );
        return sum + diff;
      }
      return sum;
    }, 0);

    const todayTotalDistanceKm = Number(
      todayRecords
        .reduce((sum, rec) => sum + (Number(rec.totalDistanceKm) || 0), 0)
        .toFixed(2),
    );

    const todaySummary = {
      sessionCount: todayRecords.length,
      completedSessionCount: todayRecords.filter(
        (r) => r.status !== "IN_PROGRESS" || Boolean(r.endTime),
      ).length,
      totalMinutes: todayTotalMinutes,
      totalHours: this.formatDuration(todayTotalMinutes),
      totalDistanceKm: todayTotalDistanceKm,
    };

    const displayRecord = activeRecord ?? latestRecord;

    return {
      isWorkStarted: Boolean(activeRecord),
      isWorkEnded: false,
      hasCompletedSessionsToday: todaySummary.completedSessionCount > 0,
      isLoginLocked: Boolean(lockState.locked),
      lockState,
      date: todayStr,
      serverTime: now.toISOString(),
      isAfter8AM,
      todaySummary,
      todaySessions: todayRecords.map(formatRecord),
      record: displayRecord ? formatRecord(displayRecord) : null,
    };
  }

  async startWork(userId: number, dto: StartWorkDto) {
    const lockState = await this.checkAndEnforceMissedPunchOutLock(userId);
    if (lockState.locked) {
      throw new ForbiddenException({
        errorCode: "ACCOUNT_LOCKED_MISSED_PUNCH_OUT",
        message:
          lockState.lockedReason ||
          "Your account is locked due to a previous missed punch-out. Please request approval from your manager.",
        data: lockState,
      });
    }

    const todayStr = this.getTodayDateString();
    const activeExisting = await this.attendanceRepo.findOne({
      where: { userId, date: todayStr, status: "IN_PROGRESS" },
      order: { id: "DESC" },
    });

    if (activeExisting && !activeExisting.endTime) {
      return {
        message: "Work session already active",
        data: activeExisting,
      };
    }

    const priorCount = await this.attendanceRepo.count({
      where: { userId, date: todayStr },
    });

    const now = new Date();
    const lat =
      dto.latitude !== undefined && dto.latitude !== null
        ? Number(dto.latitude)
        : null;
    const lng =
      dto.longitude !== undefined && dto.longitude !== null
        ? Number(dto.longitude)
        : null;

    if (lat === null || isNaN(lat) || lng === null || isNaN(lng)) {
      throw new BadRequestException(
        "GPS location coordinates (latitude and longitude) are mandatory to start work.",
      );
    }

    let location = this.cleanLocationName(dto.location || dto.spoke);
    if (
      lat &&
      lng &&
      (!location ||
        location === "Office Workspace" ||
        location === "Location detected" ||
        location === "Verified Location")
    ) {
      location = await this.reverseGeocode(
        lat,
        lng,
        location || dto.spoke || "Office Workspace",
      );
    } else if (!location) {
      location = dto.spoke || "Office Workspace";
    }

    const attendance = this.attendanceRepo.create({
      userId,
      date: todayStr,
      startTime: now,
      startLocation: location,
      startLatitude: lat,
      startLongitude: lng,
      currentLatitude: lat,
      currentLongitude: lng,
      currentLocation: location,
      lastTrackedAt: now,
      totalDistanceKm: 0,
      status: "IN_PROGRESS",
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });

    const saved = await this.attendanceRepo.save(attendance);

    // Save initial starting breadcrumb
    if (lat && lng) {
      const initialLoc = this.locationRepo.create({
        attendanceId: saved.id,
        userId,
        latitude: lat,
        longitude: lng,
        locationName: location,
        recordedAt: now,
      });
      await this.locationRepo.save(initialLoc);
    }

    return {
      message:
        priorCount > 0
          ? `Session #${priorCount + 1} started successfully`
          : "Work started successfully",
      data: saved,
    };
  }

  async trackLocation(userId: number, dto: TrackLocationDto) {
    const todayStr = this.getTodayDateString();

    let attendance: LapAttendance | null = null;
    if (dto.attendanceId) {
      attendance = await this.attendanceRepo.findOne({
        where: { id: dto.attendanceId, userId },
      });
    }

    if (!attendance) {
      attendance = await this.attendanceRepo.findOne({
        where: { userId, date: todayStr, status: "IN_PROGRESS" },
        order: { id: "DESC" },
      });
    }

    if (!attendance) {
      return { message: "No active attendance session to track" };
    }

    const now = new Date();
    const lat = Number(dto.latitude);
    const lng = Number(dto.longitude);

    // Calculate distance from last point
    let distanceIncrement = 0;
    const prevLat = attendance.currentLatitude ?? attendance.startLatitude;
    const prevLng = attendance.currentLongitude ?? attendance.startLongitude;

    if (prevLat && prevLng) {
      distanceIncrement = this.calculateDistanceKm(
        Number(prevLat),
        Number(prevLng),
        lat,
        lng,
      );
      // Filter out negligible GPS jitter (< 5 meters)
      if (distanceIncrement < 0.005) {
        distanceIncrement = 0;
      }
    }

    const currentTotalDist =
      Number(attendance.totalDistanceKm || 0) + distanceIncrement;

    let locName =
      this.cleanLocationName(dto.locationName) ||
      attendance.currentLocation ||
      "Active Movement";

    attendance.currentLatitude = lat;
    attendance.currentLongitude = lng;
    attendance.currentLocation = locName;
    attendance.lastTrackedAt = now;
    attendance.updatedAt = now;
    attendance.totalDistanceKm = parseFloat(currentTotalDist.toFixed(3));

    // If start latitude was missing when session started, backfill with first tracked coordinate
    if (
      attendance.startLatitude === null ||
      attendance.startLatitude === undefined ||
      attendance.startLongitude === null
    ) {
      attendance.startLatitude = lat;
      attendance.startLongitude = lng;
      if (
        !attendance.startLocation ||
        attendance.startLocation.startsWith("Spoke") ||
        attendance.startLocation === "Office Workspace"
      ) {
        attendance.startLocation = locName || attendance.startLocation;
      }
    }

    await this.attendanceRepo.save(attendance);

    // Avoid flooding LapAttendanceLocation with identical stationary pings.
    // Still update attendance.lastTrackedAt above for live heartbeat, but only insert
    // a new breadcrumb when the user moves >= 15m or >= 15 mins have passed.
    const lastSavedPoint = await this.locationRepo.findOne({
      where: { attendanceId: attendance.id },
      order: { recordedAt: "DESC" },
    });

    let shouldInsertPoint = !lastSavedPoint;
    if (lastSavedPoint) {
      const distFromLastSaved = this.calculateDistanceKm(
        Number(lastSavedPoint.latitude),
        Number(lastSavedPoint.longitude),
        lat,
        lng,
      );
      const elapsedMs =
        now.getTime() - new Date(lastSavedPoint.recordedAt).getTime();

      if (distFromLastSaved >= 0.015 || elapsedMs >= 15 * 60 * 1000) {
        shouldInsertPoint = true;
      }
    }

    if (shouldInsertPoint) {
      const locationPoint = this.locationRepo.create({
        attendanceId: attendance.id,
        userId,
        latitude: lat,
        longitude: lng,
        accuracy: dto.accuracy ?? null,
        speed: dto.speed ?? null,
        heading: dto.heading ?? null,
        locationName: locName || attendance.currentLocation || null,
        recordedAt: now,
      });
      await this.locationRepo.save(locationPoint);
    }

    return {
      message: "Location tracked successfully",
      data: {
        attendanceId: attendance.id,
        latitude: lat,
        longitude: lng,
        locationName: locName || attendance.currentLocation,
        totalDistanceKm: attendance.totalDistanceKm,
        lastTrackedAt: now,
      },
    };
  }

  async endWork(userId: number, dto: EndWorkDto) {
    const todayStr = this.getTodayDateString();

    const record = await this.attendanceRepo
      .createQueryBuilder("att")
      .where("att.userId = :userId", { userId })
      .andWhere("att.date = :todayStr", { todayStr })
      .andWhere("att.status = :status", { status: "IN_PROGRESS" })
      .andWhere("att.endTime IS NULL")
      .orderBy("att.id", "DESC")
      .getOne();

    if (!record) {
      throw new NotFoundException(
        "No active work session found to punch out.",
      );
    }

    const now = new Date();
    const startMillis = new Date(record.startTime).getTime();
    const endMillis = now.getTime();
    const diffMinutes = Math.max(
      0,
      Math.round((endMillis - startMillis) / (1000 * 60)),
    );
    const formattedDuration = this.formatDuration(diffMinutes);

    const endLat =
      dto.latitude ?? record.currentLatitude ?? record.startLatitude ?? null;
    const endLng =
      dto.longitude ?? record.currentLongitude ?? record.startLongitude ?? null;

    let endLocation =
      this.cleanLocationName(dto.location) ||
      this.cleanLocationName(record.currentLocation) ||
      this.cleanLocationName(record.startLocation);
    if (
      endLat &&
      endLng &&
      (!endLocation || endLocation === "Office Workspace")
    ) {
      endLocation = await this.reverseGeocode(
        Number(endLat),
        Number(endLng),
        endLocation || "Office Workspace",
      );
    } else if (!endLocation) {
      endLocation = "Office Workspace";
    }

    record.endTime = now;
    record.endLocation = endLocation;

    if (endLat !== null) record.endLatitude = Number(endLat);
    if (endLng !== null) record.endLongitude = Number(endLng);

    // If start latitude was missing when session started, backfill with coordinate
    if (
      record.startLatitude === null ||
      record.startLatitude === undefined ||
      record.startLongitude === null
    ) {
      const fallbackLat =
        record.currentLatitude ?? (endLat !== null ? Number(endLat) : null);
      const fallbackLng =
        record.currentLongitude ?? (endLng !== null ? Number(endLng) : null);
      if (fallbackLat !== null && fallbackLng !== null) {
        record.startLatitude = fallbackLat;
        record.startLongitude = fallbackLng;
        if (
          !record.startLocation ||
          record.startLocation.startsWith("Spoke") ||
          record.startLocation === "Office Workspace"
        ) {
          record.startLocation = endLocation || record.startLocation;
        }
      }
    }

    // Add remaining distance if final coords provided and differ from current
    if (
      dto.latitude &&
      dto.longitude &&
      record.currentLatitude &&
      record.currentLongitude
    ) {
      const dist = this.calculateDistanceKm(
        Number(record.currentLatitude),
        Number(record.currentLongitude),
        dto.latitude,
        dto.longitude,
      );
      if (dist >= 0.02) {
        record.totalDistanceKm = parseFloat(
          (Number(record.totalDistanceKm || 0) + dist).toFixed(3),
        );
      }
    }

    record.totalMinutes = diffMinutes;
    record.totalHours = formattedDuration;
    record.status = "COMPLETED";
    record.updatedBy = userId;
    record.updatedAt = now;

    // Save final location point
    if (endLat && endLng) {
      const finalLoc = this.locationRepo.create({
        attendanceId: record.id,
        userId,
        latitude: Number(endLat),
        longitude: Number(endLng),
        locationName: record.endLocation,
        recordedAt: now,
      });
      await this.locationRepo.save(finalLoc);
    }

    const updated = await this.attendanceRepo.save(record);

    return {
      message: "Work ended successfully",
      data: updated,
    };
  }

  cleanAndRecalculateRecord(item: LapAttendance): LapAttendance {
    if (!item) return item;

    if (
      (item.startLatitude === null || item.startLatitude === undefined) &&
      (item.currentLatitude || item.endLatitude)
    ) {
      item.startLatitude = item.currentLatitude ?? item.endLatitude ?? null;
      item.startLongitude = item.currentLongitude ?? item.endLongitude ?? null;
    }

    item.startLocation =
      this.cleanLocationName(item.startLocation) || item.startLocation;
    item.currentLocation =
      this.cleanLocationName(item.currentLocation) || item.currentLocation;

    const isEnded =
      item.status === "COMPLETED" ||
      item.status === "AUTO_END_WORK" ||
      item.status === "auto_end_work" ||
      item.status === "AUTO_ENDED" ||
      item.status === "END_WORK_HOUR" ||
      Boolean(item.endTime);

    if (!isEnded) {
      item.endLocation = null;
      item.endLatitude = null;
      item.endLongitude = null;
    } else {
      item.endLocation =
        this.cleanLocationName(item.endLocation) || item.endLocation;
      if (
        (!item.startLocation || item.startLocation.startsWith("Spoke")) &&
        item.endLocation &&
        !item.endLocation.startsWith("Spoke")
      ) {
        item.startLocation = item.endLocation;
      }
    }

    // Recalculate true working duration from startTime & endTime
    if (item.startTime && item.endTime) {
      const startMs = new Date(item.startTime).getTime();
      const endMs = new Date(item.endTime).getTime();
      if (!isNaN(startMs) && !isNaN(endMs) && endMs >= startMs) {
        const diffMinutes = Math.round((endMs - startMs) / 60000);
        item.totalMinutes = diffMinutes;
        item.totalHours = this.formatDuration(diffMinutes);
      }
    } else if (item.startTime && item.status === "IN_PROGRESS") {
      const startMs = new Date(item.startTime).getTime();
      if (!isNaN(startMs)) {
        const diffMinutes = Math.max(
          0,
          Math.round((Date.now() - startMs) / 60000),
        );
        item.totalMinutes = diffMinutes;
        item.totalHours = this.formatDuration(diffMinutes);
      }
    }

    return item;
  }

  async getAttendanceRoute(attendanceId: number) {
    const attendance = await this.attendanceRepo.findOne({
      where: { id: attendanceId },
      relations: ["user"],
    });

    if (!attendance) {
      throw new NotFoundException("Attendance record not found");
    }

    const cleaned = this.cleanAndRecalculateRecord(attendance);

    const points = await this.locationRepo.find({
      where: { attendanceId },
      order: { recordedAt: "ASC" },
    });

    return {
      data: {
        attendance: {
          id: cleaned.id,
          userId: cleaned.userId,
          userName: cleaned.user?.name || `Employee #${cleaned.userId}`,
          userEmail: cleaned.user?.email || "",
          date: cleaned.date,
          startTime: cleaned.startTime,
          startLocation: cleaned.startLocation || "Office Workspace",
          startLatitude: cleaned.startLatitude,
          startLongitude: cleaned.startLongitude,
          endTime: cleaned.endTime,
          endLocation: cleaned.endLocation,
          endLatitude: cleaned.endLatitude,
          endLongitude: cleaned.endLongitude,
          currentLatitude: cleaned.currentLatitude,
          currentLongitude: cleaned.currentLongitude,
          currentLocation: cleaned.currentLocation || "Office Workspace",
          lastTrackedAt: cleaned.lastTrackedAt,
          totalHours: cleaned.totalHours,
          totalMinutes: cleaned.totalMinutes,
          totalDistanceKm: cleaned.totalDistanceKm || 0,
          status: cleaned.status,
        },
        points: points.map((p) => ({
          id: p.id,
          latitude: Number(p.latitude),
          longitude: Number(p.longitude),
          accuracy: p.accuracy,
          speed: p.speed,
          heading: p.heading,
          locationName: this.cleanLocationName(p.locationName) || null,
          recordedAt: p.recordedAt,
        })),
      },
    };
  }

  async getMyHistory(userId: number, limit = 60, month?: string) {
    const qb = this.attendanceRepo
      .createQueryBuilder("att")
      .where("att.userId = :userId", { userId })
      .orderBy("att.date", "DESC")
      .addOrderBy("att.startTime", "DESC");

    if (month) {
      qb.andWhere("att.date LIKE :month", { month: `${month}%` });
    }

    if (!month && limit) {
      qb.take(limit);
    }

    const list = await qb.getMany();
    const cleaned = list.map((item) => this.cleanAndRecalculateRecord(item));

    return { data: cleaned };
  }

  async getAllAttendance(options?: {
    date?: string;
    month?: string;
    userId?: number;
    search?: string;
    status?: string;
    limit?: number;
    page?: number;
    actor?: { id: number; roles?: string[] };
  }) {
    const limit = options?.limit ?? 100;
    const page = options?.page ?? 1;
    const skip = (page - 1) * limit;

    const qb = this.attendanceRepo
      .createQueryBuilder("att")
      .leftJoinAndSelect("att.user", "user")
      .orderBy("att.date", "DESC")
      .addOrderBy("att.startTime", "DESC")
      .take(limit)
      .skip(skip);

    const actorRoles = (options?.actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = !options?.actor?.id || actorRoles.includes(RoleCode.ADMIN);
    if (!isAdmin) {
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(options!.actor!.id),
        true,
      );
      qb.andWhere("att.userId IN (:...teamIds)", { teamIds });
    }

    if (options?.userId) {
      qb.andWhere("att.userId = :userId", { userId: options.userId });
    }

    if (options?.date) {
      qb.andWhere("att.date = :date", { date: options.date });
    }

    if (options?.month) {
      qb.andWhere("att.date LIKE :month", { month: `${options.month}%` });
    }

    if (options?.status && options.status !== "ALL") {
      if (
        options.status === "AUTO_END_WORK" ||
        options.status === "auto_end_work" ||
        options.status === "AUTO_ENDED" ||
        options.status === "END_WORK_HOUR"
      ) {
        qb.andWhere(
          "(att.status = :s1 OR att.status = :s2 OR att.status = :s3 OR att.status = :s4)",
          {
            s1: "AUTO_END_WORK",
            s2: "auto_end_work",
            s3: "AUTO_ENDED",
            s4: "END_WORK_HOUR",
          },
        );
      } else {
        qb.andWhere("att.status = :status", { status: options.status });
      }
    }

    if (options?.search) {
      qb.andWhere(
        "(user.name LIKE :search OR user.mobile LIKE :search OR user.email LIKE :search OR att.startLocation LIKE :search OR att.endLocation LIKE :search)",
        {
          search: `%${options.search}%`,
        },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    const cleanedItems = items.map((item) =>
      this.cleanAndRecalculateRecord(item),
    );

    return {
      data: cleanedItems,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getTodaysMapData(
    date?: string,
    actor?: { id: number; roles?: string[] },
  ) {
    const targetDate = date || this.getTodayDateString();

    const qb = this.attendanceRepo
      .createQueryBuilder("att")
      .leftJoinAndSelect("att.user", "user")
      .leftJoinAndSelect("att.locations", "loc")
      .where("att.date = :targetDate", { targetDate })
      .orderBy("att.startTime", "DESC")
      .addOrderBy("loc.recordedAt", "ASC");

    const actorRoles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = !actor?.id || actorRoles.includes(RoleCode.ADMIN);
    if (!isAdmin) {
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(actor!.id),
        true,
      );
      qb.andWhere("att.userId IN (:...teamIds)", { teamIds });
    }

    const attendances = await qb.getMany();

    const cleanedRecords = attendances.map((item) => {
      const cleaned = this.cleanAndRecalculateRecord(item);
      const points = (item.locations || []).map((loc) => ({
        id: loc.id,
        latitude: Number(loc.latitude),
        longitude: Number(loc.longitude),
        accuracy: loc.accuracy,
        speed: loc.speed,
        heading: loc.heading,
        locationName: this.cleanLocationName(loc.locationName) || null,
        recordedAt: loc.recordedAt,
      }));

      const startLat =
        cleaned.startLatitude !== null && cleaned.startLatitude !== undefined
          ? Number(cleaned.startLatitude)
          : null;
      const startLng =
        cleaned.startLongitude !== null && cleaned.startLongitude !== undefined
          ? Number(cleaned.startLongitude)
          : null;
      const currentLat =
        cleaned.currentLatitude !== null &&
        cleaned.currentLatitude !== undefined
          ? Number(cleaned.currentLatitude)
          : null;
      const currentLng =
        cleaned.currentLongitude !== null &&
        cleaned.currentLongitude !== undefined
          ? Number(cleaned.currentLongitude)
          : null;
      const endLat =
        cleaned.endLatitude !== null && cleaned.endLatitude !== undefined
          ? Number(cleaned.endLatitude)
          : null;
      const endLng =
        cleaned.endLongitude !== null && cleaned.endLongitude !== undefined
          ? Number(cleaned.endLongitude)
          : null;

      // Determine the best latest/current location point
      const latestLat =
        currentLat ??
        endLat ??
        startLat ??
        (points.length > 0 ? points[points.length - 1].latitude : null);
      const latestLng =
        currentLng ??
        endLng ??
        startLng ??
        (points.length > 0 ? points[points.length - 1].longitude : null);

      return {
        id: cleaned.id,
        userId: cleaned.userId,
        user: cleaned.user
          ? {
              id: cleaned.user.id,
              name: cleaned.user.name,
              email: cleaned.user.email,
              role:
                (cleaned.user as any).role ||
                (cleaned.user as any).roles ||
                null,
              phone: (cleaned.user as any).phone || null,
            }
          : null,
        date: cleaned.date,
        startTime: cleaned.startTime,
        startLocation: cleaned.startLocation || "Office Workspace",
        startLatitude: startLat,
        startLongitude: startLng,
        currentLatitude: currentLat,
        currentLongitude: currentLng,
        currentLocation: cleaned.currentLocation || "Office Workspace",
        lastTrackedAt: cleaned.lastTrackedAt,
        endTime: cleaned.endTime,
        endLocation: cleaned.endLocation,
        endLatitude: endLat,
        endLongitude: endLng,
        latestLatitude: latestLat,
        latestLongitude: latestLng,
        totalHours: cleaned.totalHours,
        totalMinutes: cleaned.totalMinutes,
        totalDistanceKm: cleaned.totalDistanceKm || 0,
        status: cleaned.status,
        points,
        hasCoordinates: Boolean(latestLat && latestLng),
      };
    });

    const activeCount = cleanedRecords.filter(
      (r) => r.status === "IN_PROGRESS",
    ).length;
    const completedCount = cleanedRecords.filter(
      (r) => r.status === "COMPLETED",
    ).length;
    const autoEndedCount = cleanedRecords.filter(
      (r) =>
        r.status === "AUTO_END_WORK" ||
        r.status === "auto_end_work" ||
        r.status === "AUTO_ENDED" ||
        r.status === "END_WORK_HOUR",
    ).length;
    const totalDistanceKm = cleanedRecords.reduce(
      (sum, r) => sum + (Number(r.totalDistanceKm) || 0),
      0,
    );

    return {
      date: targetDate,
      stats: {
        totalUsers: cleanedRecords.length,
        activeCount,
        completedCount,
        autoEndedCount,
        totalDistanceKm: parseFloat(totalDistanceKm.toFixed(2)),
      },
      data: cleanedRecords,
    };
  }

  private async lockUserForMissedPunchOut(record: LapAttendance) {
    const todayStr = this.getTodayDateString();
    // Lock applies for missed punch-outs on previous days (or when 10 PM auto-end runs for same day so next day login is locked)
    const user = await this.userRepo.findOne({
      where: { id: Number(record.userId) },
      relations: ["roles"],
    });
    if (!user) return;

    const isAdmin = user.roles?.some((r) => r.code === RoleCode.ADMIN);
    if (isAdmin) return;
    if (record.lockResolved) return;

    const missedDate = record.date || todayStr;
    user.isLoginLocked = true;
    user.lockedReason = `Missed punch-out (End Work) on ${missedDate}`;
    user.lockedAt = new Date();
    user.lockedAttendanceId = Number(record.id);
    await this.userRepo.save(user);

    await this.auditLogRepo.save(
      this.auditLogRepo.create({
        action: "ACCOUNT_LOCKED_MISSED_PUNCH_OUT",
        entityName: "users",
        entityId: Number(user.id),
        createdBy: Number(user.id),
        snapshot: {
          userId: Number(user.id),
          userName: user.name,
          mobile: user.mobile,
          attendanceId: Number(record.id),
          missedDate,
          lockedAt: user.lockedAt,
        },
      }),
    );
  }

  async checkAndEnforceMissedPunchOutLock(userId: number) {
    const todayStr = this.getTodayDateString();
    const user = await this.userRepo.findOne({
      where: { id: Number(userId) },
      relations: ["roles", "manager", "manager.roles"],
    });

    if (!user) {
      throw new NotFoundException("User not found.");
    }

    const isAdmin = user.roles?.some((r) => r.code === RoleCode.ADMIN);
    if (!isAdmin) {
      const unresolvedPastRecords = await this.attendanceRepo
        .createQueryBuilder("att")
        .where("att.userId = :userId", { userId: Number(userId) })
        .andWhere("att.date < :todayStr", { todayStr })
        .andWhere("att.lockResolved = :resolved", { resolved: false })
        .andWhere("att.status IN (:...statuses)", {
          statuses: ["IN_PROGRESS", "AUTO_END_WORK", "auto_end_work", "AUTO_ENDED"],
        })
        .orderBy("att.date", "DESC")
        .getMany();

      if (unresolvedPastRecords.length > 0) {
        const latestMissed = unresolvedPastRecords[0];
        if (latestMissed.status === "IN_PROGRESS") {
          await this.autoCloseSingleRecord(latestMissed);
        } else if (!user.isLoginLocked) {
          await this.lockUserForMissedPunchOut(latestMissed);
        }
      }
    }

    const refreshed = await this.userRepo.findOne({
      where: { id: Number(userId) },
      relations: ["roles", "manager", "manager.roles"],
    });

    if (!refreshed?.isLoginLocked || isAdmin) {
      return { locked: false };
    }

    const pendingRequest = await this.unlockRequestRepo.findOne({
      where: {
        userId: Number(refreshed.id),
        status: UnlockRequestStatus.PENDING,
      },
      relations: ["approver", "approver.roles"],
      order: { id: "DESC" },
    });

    const missedAttendance = refreshed.lockedAttendanceId
      ? await this.attendanceRepo.findOne({
          where: { id: Number(refreshed.lockedAttendanceId) },
        })
      : null;

    const missedDate =
      missedAttendance?.date ||
      pendingRequest?.missedDate ||
      this.getTodayDateString();

    return {
      locked: true,
      lockedReason:
        refreshed.lockedReason ||
        `Missed punch-out (End Work) on ${missedDate}`,
      missedDate,
      reportingManager: refreshed.manager
        ? {
            id: Number(refreshed.manager.id),
            name: refreshed.manager.name,
            roleCode: refreshed.manager.roles?.[0]?.code ?? null,
            roleName: refreshed.manager.roles?.[0]?.name ?? null,
          }
        : null,
      pendingRequest: pendingRequest
        ? {
            id: Number(pendingRequest.id),
            status: pendingRequest.status,
            missedDate: pendingRequest.missedDate,
            approverName: pendingRequest.approver?.name ?? "Reporting Manager / Admin",
            createdAt: pendingRequest.createdAt,
          }
        : null,
    };
  }

  async submitUnlockRequest(payload: {
    mobile: string;
    password: string;
    reason?: string;
  }) {
    const mobile = normalizeMobileNumber(payload.mobile);
    const user = await this.userRepo.findOne({
      where: { mobile },
      relations: ["roles", "manager", "manager.roles"],
    });

    if (
      !user ||
      !user.isActive ||
      !(await verifyPassword(payload.password, user.passwordHash))
    ) {
      throw new UnauthorizedException("Invalid mobile number or password.");
    }

    const lockInfo = await this.checkAndEnforceMissedPunchOutLock(Number(user.id));
    if (!lockInfo.locked) {
      return {
        locked: false,
        message: "Your account is not locked. You can sign in normally.",
      };
    }

    if (lockInfo.pendingRequest) {
      return {
        locked: true,
        alreadySubmitted: true,
        message: `Unlock approval request is already pending with ${lockInfo.pendingRequest.approverName}.`,
        request: lockInfo.pendingRequest,
      };
    }

    let approverId: number | null = null;
    let approverName = "Admin";

    if (user.reportingTo) {
      const manager = await this.userRepo.findOne({
        where: { id: Number(user.reportingTo), isActive: true },
      });
      if (manager) {
        approverId = Number(manager.id);
        approverName = manager.name;
      }
    }

    if (!approverId) {
      const adminUser = await this.userRepo
        .createQueryBuilder("u")
        .innerJoin("u.roles", "r")
        .where("u.isActive = :active", { active: true })
        .andWhere("r.code = :code", { code: RoleCode.ADMIN })
        .orderBy("u.id", "ASC")
        .getOne();

      if (adminUser) {
        approverId = Number(adminUser.id);
        approverName = adminUser.name;
      }
    }

    const request = await this.unlockRequestRepo.save(
      this.unlockRequestRepo.create({
        userId: Number(user.id),
        attendanceId: user.lockedAttendanceId ? Number(user.lockedAttendanceId) : null,
        missedDate: lockInfo.missedDate || this.getTodayDateString(),
        approverId,
        status: UnlockRequestStatus.PENDING,
        requestReason: payload.reason?.trim() || "Forgot to punch out on time",
      }),
    );

    await this.auditLogRepo.save(
      this.auditLogRepo.create({
        action: "UNLOCK_REQUEST_SUBMITTED",
        entityName: "user_unlock_requests",
        entityId: Number(request.id),
        createdBy: Number(user.id),
        snapshot: {
          requestId: Number(request.id),
          userId: Number(user.id),
          userName: user.name,
          mobile: user.mobile,
          missedDate: request.missedDate,
          approverId,
          approverName,
          reason: request.requestReason,
        },
      }),
    );

    return {
      locked: true,
      message: `Unlock approval request sent to ${approverName}.`,
      request: {
        id: Number(request.id),
        status: request.status,
        missedDate: request.missedDate,
        approverName,
        createdAt: request.createdAt,
      },
    };
  }

  async getUnlockRequestsForApprover(
    actor: { id: number; roles?: string[] },
    statusFilter?: string,
  ) {
    const actorId = Number(actor?.id);
    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);

    const qb = this.unlockRequestRepo
      .createQueryBuilder("req")
      .leftJoinAndSelect("req.user", "user")
      .leftJoinAndSelect("user.roles", "userRole")
      .leftJoinAndSelect("user.state", "userState")
      .leftJoinAndSelect("req.approver", "approver")
      .leftJoinAndSelect("approver.roles", "approverRole")
      .leftJoinAndSelect("req.approvedByUser", "approvedByUser")
      .leftJoinAndSelect("approvedByUser.roles", "approvedByRole")
      .orderBy("req.createdAt", "DESC");

    if (statusFilter) {
      qb.andWhere("req.status = :status", {
        status: String(statusFilter).toUpperCase(),
      });
    }

    if (!isAdmin) {
      const subordinateIds = await this.hierarchyService.getSubordinateIds(actorId, false);
      if (subordinateIds.length > 0) {
        qb.andWhere(
          "(req.approverId = :actorId OR req.approvedBy = :actorId OR req.userId IN (:...subordinateIds))",
          { actorId, subordinateIds },
        );
      } else {
        qb.andWhere("(req.approverId = :actorId OR req.approvedBy = :actorId)", {
          actorId,
        });
      }
    }

    const list = await qb.getMany();
    return list.map((req) => ({
      id: Number(req.id),
      userId: Number(req.userId),
      userName: req.user?.name ?? "-",
      userMobile: req.user?.mobile ?? "-",
      userRole: req.user?.roles?.[0]?.name ?? req.user?.roles?.[0]?.code ?? "-",
      userState: req.user?.state?.name ?? null,
      attendanceId: req.attendanceId ? Number(req.attendanceId) : null,
      missedDate: req.missedDate,
      status: req.status,
      requestReason: req.requestReason ?? null,
      approverId: req.approverId ? Number(req.approverId) : null,
      approverName: req.approver?.name ?? null,
      approverRole: req.approver?.roles?.[0]?.name ?? null,
      approvedBy: req.approvedBy ? Number(req.approvedBy) : null,
      approvedByName: req.approvedByUser?.name ?? null,
      approvedByRole: req.approvedByUser?.roles?.[0]?.name ?? null,
      approvedAt: req.approvedAt ?? null,
      approvalRemarks: req.approvalRemarks ?? null,
      createdAt: req.createdAt,
    }));
  }

  async decideUnlockRequest(
    requestId: number,
    decision: "APPROVED" | "REJECTED",
    actor: { id: number; roles?: string[] },
    remarks?: string,
  ) {
    const actorId = Number(actor?.id);
    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);

    return this.dataSource.transaction(async (manager) => {
      const reqRepo = manager.getRepository(UserUnlockRequest);
      const userRepo = manager.getRepository(User);
      const attRepo = manager.getRepository(LapAttendance);
      const auditRepo = manager.getRepository(AuditLog);

      const request = await reqRepo.findOne({
        where: { id: requestId },
        relations: ["user", "user.roles"],
        lock: { mode: "pessimistic_write" },
      });

      if (!request) {
        throw new NotFoundException("Unlock request not found.");
      }

      if (request.status !== UnlockRequestStatus.PENDING) {
        throw new BadRequestException(
          `Unlock request is already ${request.status.toLowerCase()}.`,
        );
      }

      if (Number(request.userId) === actorId) {
        throw new ForbiddenException("You cannot approve your own unlock request.");
      }

      if (!isAdmin && Number(request.approverId) !== actorId) {
        const subtree = await this.hierarchyService.getSubordinateIds(actorId, false);
        if (!subtree.includes(Number(request.userId))) {
          throw new ForbiddenException(
            "Only the reporting manager or Admin can approve/reject this request.",
          );
        }
      }

      const approverUser = await userRepo.findOne({
        where: { id: actorId },
        relations: ["roles"],
      });

      const now = new Date();
      request.status =
        decision === "APPROVED"
          ? UnlockRequestStatus.APPROVED
          : UnlockRequestStatus.REJECTED;
      request.approvedBy = actorId;
      request.approvedAt = now;
      request.approvalRemarks =
        remarks?.trim() ||
        (decision === "APPROVED"
          ? "Approved by reporting authority"
          : "Rejected by reporting authority");

      await reqRepo.save(request);

      if (decision === "APPROVED") {
        const todayStr = this.getTodayDateString();
        await attRepo
          .createQueryBuilder()
          .update(LapAttendance)
          .set({ lockResolved: true })
          .where("user_id = :userId", { userId: Number(request.userId) })
          .andWhere("date < :todayStr", { todayStr })
          .execute();

        await userRepo.update(Number(request.userId), {
          isLoginLocked: false,
          lockedReason: null,
          lockedAt: null,
          lockedAttendanceId: null,
        });
      }

      await auditRepo.save(
        auditRepo.create({
          action:
            decision === "APPROVED" ? "UNLOCK_APPROVED" : "UNLOCK_REJECTED",
          entityName: "users",
          entityId: Number(request.userId),
          createdBy: actorId,
          snapshot: {
            requestId: Number(request.id),
            targetUserId: Number(request.userId),
            targetUserName: request.user?.name ?? null,
            targetUserMobile: request.user?.mobile ?? null,
            targetUserRole: request.user?.roles?.[0]?.code ?? null,
            missedDate: request.missedDate,
            decision,
            approvedBy: actorId,
            approvedByName: approverUser?.name ?? null,
            approvedByRole: approverUser?.roles?.[0]?.code ?? null,
            approvedAt: now.toISOString(),
            remarks: request.approvalRemarks,
          },
        }),
      );

      return {
        message:
          decision === "APPROVED"
            ? "User unlocked successfully. They can now log in again."
            : "Unlock request rejected.",
        data: {
          id: Number(request.id),
          status: request.status,
          approvedAt: request.approvedAt,
          approvedByName: approverUser?.name ?? null,
        },
      };
    });
  }

  async hasActivePunchInToday(userId: number) {
    const todayStr = this.getTodayDateString();
    const activeRecord = await this.attendanceRepo
      .createQueryBuilder("att")
      .where("att.userId = :userId", { userId: Number(userId) })
      .andWhere("att.date = :todayStr", { todayStr })
      .andWhere("att.status = :status", { status: "IN_PROGRESS" })
      .andWhere("att.endTime IS NULL")
      .orderBy("att.id", "DESC")
      .getOne();

    return {
      punchedIn: Boolean(activeRecord),
      ended: false,
    };
  }
}
