const express = require("express"), Database = require("better-sqlite3"), bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken"), path = require("path"), fs = require("fs");
const PROD = process.env.NODE_ENV === "production", PORT = process.env.PORT || 3000,
  DBP = process.env.DATABASE_PATH || "./data/tecmusic.db";
let SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  if (PROD) { console.error("JWT_SECRET ausente ou curto (use 32+ caracteres)."); process.exit(1); }
  SECRET = "segredo-somente-para-desenvolvimento-local-0000";
}
fs.mkdirSync(path.dirname(DBP), { recursive: true });
const db = new Database(DBP); db.pragma("journal_mode=WAL"); db.pragma("foreign_keys=ON");
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,pass_hash TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS courses(id INTEGER PRIMARY KEY,instrument TEXT NOT NULL,level TEXT NOT NULL,title TEXT NOT NULL,position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY,course_id INTEGER NOT NULL REFERENCES courses(id),position INTEGER NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS progress(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,lesson_id INTEGER NOT NULL REFERENCES lessons(id),done_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,lesson_id));`);

// Conteúdo inicial (aulas reais). Para adicionar cursos, insira novas linhas nas tabelas courses/lessons.
const SEED = [
  ["Violão", "Iniciante", "Violão: primeiros passos", [
    ["Conheça o violão e a postura", "Sente com as costas retas, apoie o violão na perna direita e incline o braço do instrumento levemente para cima. As seis cordas, da mais grossa para a mais fina, são Mi, Lá, Ré, Sol, Si e Mi. Toque cada corda solta e escute o som."],
    ["Afine o violão", "Abra a aba Afinador, toque uma corda solta por vez e gire a tarraxa até o ponteiro ficar no centro e verde. Comece pela Mi grossa e siga até a Mi fina. Afinar antes de estudar também treina o ouvido."],
    ["Primeiros acordes: Em e Am", "Em: dedo 2 na casa 2 da corda Lá e dedo 3 na casa 2 da corda Ré; as outras cordas soltas. Am: dedo 1 na casa 1 da corda Si, dedo 2 na casa 2 da corda Ré e dedo 3 na casa 2 da corda Sol; não toque a Mi grossa. Veja os desenhos na aba Acordes e treine a troca entre os dois por 5 minutos."]]],
  ["Violão", "Básico", "Violão: ritmo e acordes", [
    ["Batida em 4 tempos", "Ligue o metrônomo em 60 BPM e conte 1 e 2 e 3 e 4 e. Padrão clássico: baixo, baixo-cima, cima-baixo-cima. Só aumente o andamento quando conseguir repetir o padrão sem parar."],
    ["Acordes C, G e D", "C: dedo 1 na casa 1 da corda Si, dedo 2 na casa 2 da corda Ré, dedo 3 na casa 3 da corda Lá. G: dedo 2 na casa 2 da Lá, dedo 3 na casa 3 da Mi grossa e dedo 4 na casa 3 da Mi fina. D: dedo 1 na casa 2 da Sol, dedo 2 na casa 2 da Mi fina e dedo 3 na casa 3 da Si. Treine as trocas C para G e G para D."]]],
];
if (!db.prepare("SELECT COUNT(*) n FROM courses").get().n) {
  const ic = db.prepare("INSERT INTO courses(instrument,level,title,position) VALUES(?,?,?,?)"),
    il = db.prepare("INSERT INTO lessons(course_id,position,title,body) VALUES(?,?,?,?)");
  db.transaction(() => SEED.forEach((c, i) => { const id = ic.run(c[0], c[1], c[2], i).lastInsertRowid; c[3].forEach((l, j) => il.run(id, j, l[0], l[1])); }))();
}

const hits = new Map();
function rl(key, max, ms) { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms); if (a.length >= max) return false; a.push(now); hits.set(key, a); return true; }
const uidOf = req => { try { return jwt.verify(decodeURIComponent(/(?:^|;\s*)tm=([^;]+)/.exec(req.headers.cookie || "")[1]), SECRET).uid; } catch (e) { return null; } };
const auth = (req, res, next) => { const u = uidOf(req); if (!u) return res.status(401).json({ error: "Entre na sua conta." }); req.uid = u; next(); };
const login = (res, id) => res.cookie("tm", jwt.sign({ uid: id }, SECRET, { expiresIn: "7d" }), { httpOnly: true, sameSite: "lax", secure: PROD, maxAge: 7 * 864e5 });
const pub = u => ({ id: u.id, name: u.name, email: u.email });
const DUMMY = bcrypt.hashSync("x", 12);

const app = express();
app.set("trust proxy", 1);
app.use((req, res, next) => { res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY" }); next(); });
app.use(express.json({ limit: "20kb" }));
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

app.post("/api/register", (req, res) => {
  if (!rl("a" + req.ip, 10, 9e5)) return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
  const name = String(req.body.name || "").trim(), email = String(req.body.email || "").trim().toLowerCase(), pw = String(req.body.password || "");
  if (name.length < 2 || name.length > 60) return res.status(400).json({ error: "Informe seu nome (2 a 60 letras)." });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return res.status(400).json({ error: "E-mail inválido." });
  if (pw.length < 8 || pw.length > 100) return res.status(400).json({ error: "A senha precisa ter de 8 a 100 caracteres." });
  try {
    const id = db.prepare("INSERT INTO users(email,name,pass_hash) VALUES(?,?,?)").run(email, name, bcrypt.hashSync(pw, 12)).lastInsertRowid;
    login(res, id); res.status(201).json({ id, name, email });
  } catch (e) { if (/UNIQUE/.test(e.message)) return res.status(409).json({ error: "Este e-mail já tem cadastro." }); console.error(e); res.status(500).json({ error: "Erro ao criar a conta." }); }
});
app.post("/api/login", (req, res) => {
  if (!rl("a" + req.ip, 10, 9e5)) return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
  const u = db.prepare("SELECT * FROM users WHERE email=?").get(String(req.body.email || "").trim().toLowerCase());
  const ok = bcrypt.compareSync(String(req.body.password || ""), u ? u.pass_hash : DUMMY);
  if (!u || !ok) return res.status(401).json({ error: "E-mail ou senha incorretos." });
  login(res, u.id); res.json(pub(u));
});
app.post("/api/logout", (req, res) => { res.clearCookie("tm"); res.json({ ok: true }); });
app.get("/api/me", auth, (req, res) => { const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.uid); if (!u) return res.status(401).json({ error: "Entre na sua conta." }); res.json(pub(u)); });

app.get("/api/courses", auth, (req, res) => {
  const done = new Set(db.prepare("SELECT lesson_id FROM progress WHERE user_id=?").all(req.uid).map(r => r.lesson_id));
  const ls = db.prepare("SELECT * FROM lessons ORDER BY course_id,position").all();
  res.json(db.prepare("SELECT * FROM courses ORDER BY position").all().map(c => ({ id: c.id, instrument: c.instrument, level: c.level, title: c.title,
    lessons: ls.filter(l => l.course_id === c.id).map(l => ({ id: l.id, title: l.title, body: l.body, done: done.has(l.id) })) })));
});
app.post("/api/progress", auth, (req, res) => {
  const lid = Number(req.body.lessonId);
  if (!db.prepare("SELECT 1 FROM lessons WHERE id=?").get(lid)) return res.status(404).json({ error: "Aula não encontrada." });
  if (req.body.done) db.prepare("INSERT OR IGNORE INTO progress(user_id,lesson_id) VALUES(?,?)").run(req.uid, lid);
  else db.prepare("DELETE FROM progress WHERE user_id=? AND lesson_id=?").run(req.uid, lid);
  res.json({ ok: true });
});

app.post("/api/teacher", auth, async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: "Professor com IA indisponível: o servidor ainda não tem a ANTHROPIC_API_KEY configurada." });
  const q = String(req.body.question || "").trim().slice(0, 1000);
  if (!q) return res.status(400).json({ error: "Escreva uma pergunta." });
  if (!rl("t" + req.uid, 20, 36e5)) return res.status(429).json({ error: "Limite de perguntas por hora atingido." });
  const done = db.prepare("SELECT l.title FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? ORDER BY p.done_at").all(req.uid).map(r => r.title);
  const system = "Você é o professor de música do aplicativo tec MUSIC. Responda em português do Brasil, de forma curta, clara e encorajadora, adaptando a explicação ao nível do aluno. Aulas já concluídas por ele: " + (done.join("; ") || "nenhuma") + ". Se não souber algo, diga. Não invente fatos sobre músicas específicas.";
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 600, system, messages: [{ role: "user", content: q }] }) });
    const d = await r.json(); if (!r.ok) throw new Error((d.error && d.error.message) || "HTTP " + r.status);
    res.json({ answer: d.content.filter(b => b.type === "text").map(b => b.text).join("\n") });
  } catch (e) { console.error("teacher:", e.message); res.status(502).json({ error: "Não consegui falar com a IA agora. Tente novamente em instantes." }); }
});

app.use("/api", (req, res) => res.status(404).json({ error: "Rota não encontrada." }));
app.use((err, req, res, next) => { console.error(err); res.status(err.status || 500).json({ error: err.status === 400 ? "Requisição inválida." : "Erro interno." }); });
if (require.main === module) app.listen(PORT, () => console.log("tec MUSIC em http://localhost:" + PORT));
module.exports = app;
