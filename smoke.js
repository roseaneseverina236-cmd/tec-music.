// Teste de ponta a ponta: sobe o servidor com um banco temporário e exercita a API real.
const os = require("os"), path = require("path"), assert = require("assert");
process.env.DATABASE_PATH = path.join(os.tmpdir(), "tm-" + Date.now() + ".db");
delete process.env.ANTHROPIC_API_KEY;
const app = require("./server.js");
const srv = app.listen(0, async () => {
  const base = "http://localhost:" + srv.address().port; let cookie = "";
  const call = async (m, u, b) => { const r = await fetch(base + u, { method: m, headers: { "content-type": "application/json", cookie }, body: b ? JSON.stringify(b) : undefined });
    const c = r.headers.get("set-cookie"); if (c) cookie = c.split(";")[0]; return { s: r.status, d: await r.json().catch(() => ({})) }; };
  const t = async (nome, fn) => { try { await fn(); console.log("ok  -", nome); } catch (e) { console.log("FALHOU -", nome, "\n   ", e.message); process.exitCode = 1; } };
  await t("sem login: cursos bloqueados (401)", async () => assert.equal((await call("GET", "/api/courses")).s, 401));
  await t("cadastro com senha curta é recusado (400)", async () => assert.equal((await call("POST", "/api/register", { name: "Ana", email: "ana@ex.com", password: "123" })).s, 400));
  await t("cadastro com e-mail inválido é recusado (400)", async () => assert.equal((await call("POST", "/api/register", { name: "Ana", email: "ana", password: "senha12345" })).s, 400));
  await t("cadastro válido (201) e já entra logada", async () => { const r = await call("POST", "/api/register", { name: "Ana", email: "ana@ex.com", password: "senha12345" }); assert.equal(r.s, 201); assert.equal((await call("GET", "/api/me")).d.email, "ana@ex.com"); });
  await t("e-mail repetido é recusado (409)", async () => assert.equal((await call("POST", "/api/register", { name: "Ana", email: "ANA@ex.com", password: "senha12345" })).s, 409));
  let lessons;
  await t("cursos e aulas vêm do banco", async () => { const r = await call("GET", "/api/courses"); assert.equal(r.s, 200); assert(r.d.length >= 2); lessons = r.d.flatMap(c => c.lessons); assert(lessons.length >= 5); });
  await t("concluir aula salva o progresso", async () => { assert.equal((await call("POST", "/api/progress", { lessonId: lessons[0].id, done: true })).s, 200); assert.equal((await call("GET", "/api/courses")).d[0].lessons[0].done, true); });
  await t("desmarcar aula remove o progresso", async () => { await call("POST", "/api/progress", { lessonId: lessons[0].id, done: false }); assert.equal((await call("GET", "/api/courses")).d[0].lessons[0].done, false); });
  await t("aula inexistente (404)", async () => assert.equal((await call("POST", "/api/progress", { lessonId: 9999, done: true })).s, 404));
  await t("professor IA sem chave informa o motivo (503)", async () => { const r = await call("POST", "/api/teacher", { question: "oi" }); assert.equal(r.s, 503); assert(/ANTHROPIC_API_KEY/.test(r.d.error)); });
  await t("sair encerra a sessão", async () => { await call("POST", "/api/logout"); cookie = ""; assert.equal((await call("GET", "/api/me")).s, 401); });
  await t("login com senha errada (401)", async () => assert.equal((await call("POST", "/api/login", { email: "ana@ex.com", password: "errada1234" })).s, 401));
  await t("login correto (200)", async () => assert.equal((await call("POST", "/api/login", { email: "ana@ex.com", password: "senha12345" })).s, 200));
  await t("página inicial é servida", async () => { const r = await fetch(base + "/"); assert.equal(r.status, 200); assert((await r.text()).includes("tec")); });
  srv.close();
});
