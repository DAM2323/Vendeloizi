# Clothsy AI try-on API: resumen técnico

Fuente: https://clothsyai.fabricvton.com/docs/api (leída el 24 dic 2026).

- SDK: `clothsy-ai` en npm (0.1.1, MIT, sin dependencias). Solo servidor. Lee `CLOTHSY_API_KEY`.
- Base: `https://api.clothsyai.fabricvton.com/api/v1`, `Authorization: Bearer clothsy_live_...`.
- Entrada: foto de **una persona adulta** (ideal cuerpo entero, de frente) más imagen de **una prenda**. Es decir, el modelo lo ponemos nosotros.
- Costo: 1 crédito por try-on terminado, los fallidos se devuelven. 20 créditos gratis por cuenta (el hackathon menciona 100, por confirmar).
- Imágenes: JPEG o PNG, máximo 4 MB, recomendado 1600 px. No acepta WebP.
- La mayoría de resultados está en menos de 30 s.

## Endpoints
| Método | Ruta | Notas |
|---|---|---|
| POST | `/images` | multipart `file`. Devuelve `{ id, expiresAt }`. Gratis, dura 24 h, reutilizable. 30 por minuto. El id mide hasta 600 caracteres. |
| POST | `/tryons` | Cabecera `Idempotency-Key` obligatoria (8 a 128 de `[A-Za-z0-9_-]`). Cuerpo: `personImageId` o `personImageUrl`, `garmentImageId` o `garmentImageUrl`, `title` opcional (120), `consent: true`. Responde 202 `{ id, status: "pending", pollUrl }`. 12 por minuto. |
| GET | `/tryons/{id}` | `{ id, status: pending/success/failed, resultUrl, message? }`. Consultar cada 2 a 3 s. Un fallido también es HTTP 200. |
| GET | `/account` | Créditos restantes, gratis. |

La misma `Idempotency-Key` devuelve el mismo try-on y nunca cobra dos veces.

`resultUrl` dura 24 h: hay que copiar los bytes **sin recomprimir** a nuestro storage, para conservar la etiqueta XMP de IA. La interfaz debe rotular la imagen como generada por IA, también en el `alt`.

## Códigos de error
- Reintentar con la misma clave: `RATE_LIMITED` (429, `Retry-After`), `INTERNAL_ERROR` (500), `START_FAILED` (502), `UNAVAILABLE` (503).
- No reintentar sin cambios: `MISSING_IDEMPOTENCY_KEY`, `INVALID_IMAGE_URL`, `IMAGE_DOWNLOAD_FAILED`, `UNSUPPORTED_IMAGE`, `INVALID_IMAGE_ID` (400), `INVALID_API_KEY` (401), `INSUFFICIENT_CREDITS` (402), `CONSENT_REQUIRED` (403), `IMAGE_TOO_LARGE` (413), `PERSON_PHOTO_REJECTED`, `IMAGE_REJECTED`, `GARMENT_REJECTED` (422).

## SDK
```ts
const clothsy = new Clothsy();
const { id } = await clothsy.images.upload(bytes, { contentType: "image/jpeg" });
const t = await clothsy.tryons.create({ person: { imageId }, garment: { imageId: id }, title, consent: true, idempotencyKey });
const r = await clothsy.tryons.retrieve(t.id); // un fallido se devuelve, no se lanza
const credits = await clothsy.account.credits();
```
Errores tipados: `ClothsyError` (`status`, `code`), `InsufficientCreditsError`, `RateLimitError` (`retryAfter`), `ValidationError`, `TryOnFailedError`, `TryOnTimeoutError`.

También trae `clothsy-ai/next` (`createTryOnRoute`) y `clothsy-ai/react` (`TryOnButton`, `useTryOn`) para que un comprador se pruebe la prenda con su propia foto y consentimiento.
