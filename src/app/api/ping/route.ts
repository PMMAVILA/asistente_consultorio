/** Prueba de conexión con el servidor: el navegador la consulta para saber si hay internet de verdad (no solo red local). */
export const dynamic = "force-dynamic";
export const GET = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
export const HEAD = GET;
