#!/usr/bin/env node
import http from "node:http";

const port = Number.parseInt(process.env.PORT, 10) || 3000;
const req = http.request(
  { hostname: "localhost", port, path: "/api/health", method: "GET", timeout: 5000 },
  (res) => {
    const ok = res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 300;
    res.resume();
    process.exit(ok ? 0 : 1);
  },
);
req.on("error", () => process.exit(1));
req.on("timeout", () => { req.destroy(); process.exit(1); });
req.end();
