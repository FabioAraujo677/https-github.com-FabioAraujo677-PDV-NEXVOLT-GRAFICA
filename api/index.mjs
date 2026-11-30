import { createRequire } from "module";

const require = createRequire(import.meta.url);
let cachedApp = null;

export default async function handler(req, res) {
  try {
    if (!cachedApp) {
      const mod = require("../dist/server.cjs");
      cachedApp = mod?.default || mod;
    }
    return cachedApp(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(
      JSON.stringify({
        success: false,
        error: err?.message || "Erro ao carregar servidor da API.",
        message: err?.message || "Erro ao carregar servidor da API."
      })
    );
  }
}
