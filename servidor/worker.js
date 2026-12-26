// Servicio de sincronización de Al Día (Cloudflare Workers + D1).
// Guarda un solo paquete, ya cifrado por la app: acá no se puede leer. El permiso sale del código de
// sincronización, que nunca llega: solo llega una llave derivada de él, y se guarda su huella (SHA-256).
// La primera vez que un dispositivo activa la sincronización, la caja queda tomada; nadie más puede crear otra.
const MAXIMO = 1_500_000; // D1 admite hasta 2 MB por fila

const huella = async texto => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    const origen = req.headers.get('Origin');
    const permitido = env.ORIGEN.split(',').includes(origen);
    const cabeceras = {
      'Cache-Control': 'no-store', 'Vary': 'Origin',
      ...(permitido ? { 'Access-Control-Allow-Origin': origen, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Access-Control-Max-Age': '86400' } : {}),
    };
    const responder = (status, cuerpo) => Response.json(cuerpo, { status, headers: cabeceras });
    if (!permitido) return responder(403, { error: 'origen' });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras });
    const url = new URL(req.url);
    if (url.pathname !== '/v1') return responder(404, { error: 'ruta' });
    const llave = (req.headers.get('Authorization') || '').match(/^Bearer ([\w+/=-]{40,64})$/)?.[1];
    if (!llave) return responder(401, { error: 'llave' });
    const h = await huella(llave);

    try {
      const caja = await env.DB.prepare('SELECT llave, version FROM caja WHERE id = 1').first();
      if (caja && caja.llave !== h) return responder(403, { error: 'codigo' });

      if (req.method === 'GET') {
        if (!caja) return responder(404, { error: 'vacia' });
        if (Number(url.searchParams.get('desde')) === caja.version) return responder(200, { version: caja.version });
        const fila = await env.DB.prepare('SELECT version, datos FROM caja WHERE id = 1 AND llave = ?').bind(h).first();
        return fila ? responder(200, fila) : responder(404, { error: 'vacia' });
      }
      if (req.method === 'PUT') {
        const texto = await req.text();
        if (texto.length > MAXIMO) return responder(413, { error: 'tamaño' });
        let cuerpo;
        try { cuerpo = JSON.parse(texto); } catch { return responder(400, { error: 'formato' }); }
        const { version, datos } = cuerpo || {};
        if (!Number.isInteger(version) || version < 0 || typeof datos !== 'string' || !datos) return responder(400, { error: 'formato' });
        // Solo escribe si nadie escribió antes: si no, 409 y la app une los cambios y reintenta
        const r = version === 0
          ? await env.DB.prepare('INSERT INTO caja (id, llave, version, datos, fecha) VALUES (1, ?, 1, ?, ?) ON CONFLICT DO NOTHING').bind(h, datos, Date.now()).run()
          : await env.DB.prepare('UPDATE caja SET version = version + 1, datos = ?, fecha = ? WHERE id = 1 AND llave = ? AND version = ?').bind(datos, Date.now(), h, version).run();
        if (r.meta.changes) return responder(200, { version: version + 1 });
        return caja || version === 0 ? responder(409, { error: 'version' }) : responder(404, { error: 'vacia' });
      }
      if (req.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM caja WHERE id = 1 AND llave = ?').bind(h).run();
        return responder(200, {});
      }
      return responder(405, { error: 'metodo' });
    } catch (e) {
      console.error(e);
      return responder(500, { error: 'servicio' });
    }
  },
};
