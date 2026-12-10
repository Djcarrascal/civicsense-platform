import { HttpErrorResponse, HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Sesion } from './sesion';

const conToken: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const token = sesion.actual()?.token;
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === 401 && token && sesion.actual()?.token === token) sesion.cerrar();
      return throwError(() => e);
    }),
  );
};

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideHttpClient(withInterceptors([conToken]))],
};
