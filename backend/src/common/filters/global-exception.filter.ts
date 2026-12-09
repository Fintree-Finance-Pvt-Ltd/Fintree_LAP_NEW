import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = exception instanceof HttpException ? exception.getResponse() : {};
    const bodyObj = typeof body === 'object' && body !== null ? (body as Record<string, any>) : {};

    response.status(status).json({
      success: false,
      message: bodyObj.message ?? (typeof body === 'string' ? body : 'Internal server error'),
      errorCode: bodyObj.errorCode ?? bodyObj.code ?? (status === 400 ? 'VALIDATION_ERROR' : 'REQUEST_FAILED'),
      data: bodyObj.data ?? null,
      errors: bodyObj.errors ?? bodyObj.message ?? [],
      requestId: request.requestId,
    });
  }
}
