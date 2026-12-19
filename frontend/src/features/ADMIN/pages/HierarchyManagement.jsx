import { useCallback, useEffect, useState } from "react";
import {
  FaGlobe,
  FaMapMarkedAlt,
  FaPlus,
  FaSitemap,
  FaUserTie,
  FaUsers,
} from "react-icons/fa";
import { useAuth } from "../../../hooks/useAuth";
import { hierarchyApi } from "../hierarchyApi";

function unwrapList(res) {
  return res?.data?.data ?? res?.data ?? res ?? [];
}

function BmCard({ bm, direct = false }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-800">{bm.name}</span>
            <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
              BM {direct ? "• Direct to State Head" : ""}
            </span>
          </div>
          <div className="text-xs text-slate-500">{bm.mobile}</div>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-600 shadow-xs">
          {bm.rms?.length || 0} RMs
        </span>
      </div>

      {bm.rms?.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {bm.rms.map((rm) => (
            <div
              key={rm.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-700">{rm.name}</div>
                <div className="text-[11px] text-slate-400">{rm.mobile}</div>
              </div>
              <span className="ml-2 shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                RM
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-400">No RMs assigned yet.</p>
      )}
    </div>
  );
}

export default function HierarchyManagement() {
  const { user } = useAuth();
  const roles = (user?.roles ?? []).map((r) => String(r).toUpperCase());
  const isAdmin = roles.includes("ADMIN");

  const [tree, setTree] = useState([]);
  const [myTeam, setMyTeam] = useState([]);
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [countryForm, setCountryForm] = useState({ name: "", code: "" });
  const [stateForm, setStateForm] = useState({ countryId: "", name: "", code: "" });
  const [savingCountry, setSavingCountry] = useState(false);
  const [savingState, setSavingState] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [treeRes, countriesRes, teamRes] = await Promise.all([
        hierarchyApi.getTree(),
        hierarchyApi.getCountries(),
        hierarchyApi.getMyTeam(),
      ]);
      const treeList = unwrapList(treeRes);
      const countriesList = unwrapList(countriesRes);
      const teamList = unwrapList(teamRes);

      setTree(Array.isArray(treeList) ? treeList : []);
      setCountries(Array.isArray(countriesList) ? countriesList : []);
      setMyTeam(Array.isArray(teamList) ? teamList : []);

      if (Array.isArray(countriesList) && countriesList.length && !stateForm.countryId) {
        setStateForm((prev) => ({ ...prev, countryId: String(countriesList[0].id) }));
      }
    } catch (err) {
      setError(err?.message || "Unable to load hierarchy data.");
    } finally {
      setLoading(false);
    }
  }, [stateForm.countryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCountry = async (e) => {
    e.preventDefault();
    if (!countryForm.name.trim() || !countryForm.code.trim()) return;
    try {
      setSavingCountry(true);
      setActionMessage("");
      await hierarchyApi.createCountry({
        name: countryForm.name.trim(),
        code: countryForm.code.trim().toUpperCase(),
      });
      setCountryForm({ name: "", code: "" });
      setActionMessage("Country added successfully.");
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to add country.");
    } finally {
      setSavingCountry(false);
    }
  };

  const handleCreateState = async (e) => {
    e.preventDefault();
    if (!stateForm.countryId || !stateForm.name.trim()) return;
    try {
      setSavingState(true);
      setActionMessage("");
      await hierarchyApi.createState({
        countryId: Number(stateForm.countryId),
        name: stateForm.name.trim(),
        code: stateForm.code.trim().toUpperCase() || undefined,
      });
      setStateForm((prev) => ({ ...prev, name: "", code: "" }));
      setActionMessage("State added successfully.");
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to add state.");
    } finally {
      setSavingState(false);
    }
  };

  return (
    <div className="space-y-7 pb-10">
      <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-r from-[#0f2942] via-[#1a4cb0] to-[#2575fc] px-6 py-8 text-white shadow-xl md:px-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/10 text-2xl">
              <FaSitemap />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                Sales Hierarchy &amp; Geography
              </h1>
              <p className="mt-1.5 text-sm text-blue-100/90">
                Country &rarr; State &rarr; State Head &rarr; Cluster Manager &rarr; Branch Manager (BM) &rarr; RM
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
          >
            Refresh Tree
          </button>
        </div>
      </section>

      {actionMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {actionMessage}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}

      {isAdmin && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleCreateCountry}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <FaGlobe className="text-indigo-600" />
              <h2 className="text-base font-bold text-slate-800">Add Country</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                value={countryForm.name}
                onChange={(e) => setCountryForm({ ...countryForm, name: e.target.value })}
                placeholder="Country name (e.g. India)"
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-indigo-500 focus:bg-white sm:col-span-2"
              />
              <input
                value={countryForm.code}
                onChange={(e) => setCountryForm({ ...countryForm, code: e.target.value })}
                placeholder="Code (IN)"
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm uppercase outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingCountry}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <FaPlus />
              {savingCountry ? "Adding..." : "Add Country"}
            </button>
          </form>

          <form
            onSubmit={handleCreateState}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <FaMapMarkedAlt className="text-indigo-600" />
              <h2 className="text-base font-bold text-slate-800">Add State</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={stateForm.countryId}
                onChange={(e) => setStateForm({ ...stateForm, countryId: e.target.value })}
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value="">Select Country</option>
                {countries.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              <input
                value={stateForm.name}
                onChange={(e) => setStateForm({ ...stateForm, name: e.target.value })}
                placeholder="State name (e.g. Rajasthan)"
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              />
              <input
                value={stateForm.code}
                onChange={(e) => setStateForm({ ...stateForm, code: e.target.value })}
                placeholder="Code (RJ)"
                className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm uppercase outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingState}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <FaPlus />
              {savingState ? "Adding..." : "Add State"}
            </button>
          </form>
        </section>
      )}

      {!isAdmin && myTeam.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-2.5">
            <FaUsers className="text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-800">My Reporting Team</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {myTeam.map((member) => (
              <div
                key={member.id}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800">
                    {member.name} {member.isSelf ? "(You)" : ""}
                  </span>
                  <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    {member.roleName || member.roleCode}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-indigo-600">{member.mobile}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {[member.stateName, member.countryName].filter(Boolean).join(", ") || "-"}
                </div>
                {member.managerName && (
                  <div className="mt-1 text-[11px] text-slate-400">
                    Reports to: {member.managerName}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-6">
        {loading ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading sales hierarchy...
          </div>
        ) : tree.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            No countries configured yet.
          </div>
        ) : (
          tree.map((country) => (
            <div
              key={country.id}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                    <FaGlobe />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-800">
                      {country.name}{" "}
                      <span className="text-xs font-bold text-slate-400">({country.code})</span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      {country.states?.length || 0} states
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-5">
                {country.states?.length ? (
                  country.states.map((state) => (
                    <div
                      key={state.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/40 p-5"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-slate-800">
                          {state.name}
                          {state.code ? ` (${state.code})` : ""}
                        </h3>
                        <span className="text-xs font-semibold text-slate-500">
                          {state.stateHeads?.length || 0} State Head(s)
                        </span>
                      </div>

                      <div className="mt-4 space-y-4">
                        {state.stateHeads?.length ? (
                          state.stateHeads.map((sh) => (
                            <div
                              key={sh.id}
                              className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                                <div className="flex items-center gap-3">
                                  <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white">
                                    <FaUserTie />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-sm font-extrabold text-slate-800">
                                        {sh.name}
                                      </span>
                                      <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                        STATE HEAD
                                      </span>
                                    </div>
                                    <div className="text-xs text-slate-500">{sh.mobile}</div>
                                  </div>
                                </div>
                              </div>

                              {/* Cluster Managers under State Head */}
                              {sh.clusterManagers?.length > 0 && (
                                <div className="mt-4 space-y-4">
                                  {sh.clusterManagers.map((cm) => (
                                    <div
                                      key={cm.id}
                                      className="rounded-2xl border border-purple-200 bg-purple-50/30 p-4"
                                    >
                                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                          <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-slate-800">
                                              {cm.name}
                                            </span>
                                            <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                                              CLUSTER MANAGER
                                            </span>
                                          </div>
                                          <div className="text-xs text-slate-500">{cm.mobile}</div>
                                        </div>
                                        <span className="text-xs font-bold text-purple-700">
                                          {cm.branchManagers?.length || 0} BMs
                                          {cm.directRms?.length ? ` • ${cm.directRms.length} Direct RMs` : ""}
                                        </span>
                                      </div>

                                      <div className="space-y-3">
                                        {cm.branchManagers?.length ? (
                                          cm.branchManagers.map((bm) => (
                                            <BmCard key={bm.id} bm={bm} />
                                          ))
                                        ) : !cm.directRms?.length ? (
                                          <p className="text-xs text-slate-400">
                                            No BMs or RMs assigned under this Cluster Manager.
                                          </p>
                                        ) : null}

                                        {cm.directRms?.length > 0 && (
                                          <div className="rounded-2xl border border-slate-200 bg-white/80 p-3.5">
                                            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-purple-700">
                                              RMs reporting directly to Cluster Manager
                                            </div>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                              {cm.directRms.map((rm) => (
                                                <div
                                                  key={rm.id}
                                                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2"
                                                >
                                                  <div className="min-w-0">
                                                    <div className="truncate text-xs font-bold text-slate-700">{rm.name}</div>
                                                    <div className="text-[11px] text-slate-400">{rm.mobile}</div>
                                                  </div>
                                                  <span className="ml-2 shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                                    RM
                                                  </span>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Direct BMs reporting directly to State Head */}
                              {sh.directBranchManagers?.length > 0 && (
                                <div className="mt-4 space-y-3">
                                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Branch Managers reporting directly to State Head
                                  </div>
                                  {sh.directBranchManagers.map((bm) => (
                                    <BmCard key={bm.id} bm={bm} direct />
                                  ))}
                                </div>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-400">
                            No State Head assigned in {state.name} yet.
                          </p>
                        )}

                        {state.unassignedUsers?.length > 0 && (
                          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
                            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-800">
                              Other / Unlinked Users in {state.name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {state.unassignedUsers.map((u) => (
                                <span
                                  key={u.id}
                                  className="rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                                >
                                  {u.name} ({u.roleName || u.roleCode}) • {u.mobile}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">No states added in {country.name}.</p>
                )}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
