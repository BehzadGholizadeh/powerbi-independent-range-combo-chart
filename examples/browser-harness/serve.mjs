// Minimal static server for the visual harness: node examples/browser-harness/serve.mjs [port]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const port = Number(process.argv[2] ?? 5178);
createServer(async (req, res) => {
    try {
        const html = await readFile(new URL("./harness.html", import.meta.url));
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
    } catch (e) {
        res.writeHead(500).end(String(e));
    }
}).listen(port, "127.0.0.1", () => console.log(`harness on http://127.0.0.1:${port}`));
