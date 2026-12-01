/* eslint-disable @typescript-eslint/no-require-imports -- precarga CommonJS de Node antes que Next y Undici */
const http = require("node:http");
const net = require("node:net");
const { appMayRead, appMayUpgrade } = require("./network.cjs");

const app = new URL(process.env.PREVIEW_APP_ORIGIN);
const backend = new URL(process.env.PREVIEW_BACKEND_ORIGIN);
const instance = process.env.PREVIEW_INSTANCE;
if (!instance || [app, backend].some((url) => url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.href !== `${url.origin}/`)) {
  throw new Error("Guard de preview: orígenes locales no válidos");
}

// Se carga antes de Next y de Undici. La valla TCP cubre HTTP nativo, fetch y sockets
// de dependencias. No es un sandbox para código arbitrario o procesos ajenos al launcher.
const socketConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [target, host] = Array.isArray(args[0]) ? args[0] : args;
  const options = typeof target === "object" && target !== null ? target : { port: target, host };
  if (options.path || options.host !== "127.0.0.1" || ![app.port, backend.port].includes(String(options.port))) {
    queueMicrotask(() => this.destroy(new Error("Vista previa: conexión fuera de los orígenes locales")));
    return this;
  }
  return socketConnect.apply(this, args);
};

const fetchLocal = globalThis.fetch;
globalThis.fetch = async function (input, options) {
  const url = new URL(input?.url ?? input);
  if (![app.origin, backend.origin].includes(url.origin) || url.username || url.password) {
    throw new Error("Vista previa: destino HTTP fuera de los orígenes locales");
  }
  return fetchLocal(input, { ...options, redirect: "error" });
};

// Fuera de los handlers de la app; también cubre peticiones que no pasan por Chrome.
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, ...args) {
  if ((event === "request" || event === "upgrade" || event === "connect") && this.address()?.port === Number(app.port)) {
    const [req, response] = args;
    const target = req.url?.startsWith("/") ? URL.parse(req.url, app.origin) : null;
    const ownRequest = req.headers.host === app.host && target?.origin === app.origin && target.username === "" && target.password === "";
    if (event !== "request") {
      if (event !== "upgrade" || !ownRequest || !appMayUpgrade(target.pathname)) {
        response.destroy();
        return true;
      }
    } else {
      response.setHeader("x-local-preview-instance", instance);
      if (ownRequest && req.method === "GET" && target.pathname === "/__preview_ready") {
        response.writeHead(204);
        response.end();
        return true;
      }
      if (!ownRequest || !appMayRead(req.method, target.pathname)) {
        response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
        response.end("Acción no disponible en la vista previa");
        return true;
      }
    }
  }
  return emit.call(this, event, ...args);
};

if (process.send) {
  process.on("message", (message) => {
    if (message === "cerrar-vista-previa") process.emit("SIGTERM", "SIGTERM");
  });
}
