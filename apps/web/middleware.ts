// Clerk-Middleware: Auth-Kontext für die ganze App; ALLE Routen bleiben
// öffentlich (Anforderung: alles ohne Login sichtbar). Schutz einzelner
// Routen kommt später, wenn Watchlist/Alerts an Accounts hängen.
import { clerkMiddleware } from '@clerk/nextjs/server';

export default clerkMiddleware();

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/__clerk/:path*',
    '/(api|trpc)(.*)',
  ],
};
