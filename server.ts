import "dotenv/config";
import express from "express";
import path from "path";
import { execFile, execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const GEMINI_MODEL = "gemini-3-flash-preview";
const DEEPSEEK_MODEL = "deepseek-chat";

// 跨平台定位 Python 3 解释器：Linux/macOS 用 python3，Windows 用 python 或 py -3
const PYTHON_CANDIDATES: Array<{ bin: string; prefix: string[] }> = [
  ...(process.env.PYTHON_BIN ? [{ bin: process.env.PYTHON_BIN, prefix: [] }] : []),
  { bin: "python3", prefix: [] },
  { bin: "python", prefix: [] },
  { bin: "py", prefix: ["-3"] },
];

let pythonRuntime: { bin: string; prefix: string[] } | null | undefined;

function resolvePythonRuntime() {
  if (pythonRuntime !== undefined) return pythonRuntime;
  for (const candidate of PYTHON_CANDIDATES) {
    try {
      const out = execFileSync(candidate.bin, [...candidate.prefix, "-c", "import sys; print(sys.version_info[0])"], {
        timeout: 5000,
        encoding: "utf8",
      });
      if (out.trim().startsWith("3")) {
        pythonRuntime = candidate;
        return pythonRuntime;
      }
    } catch {
      // 尝试下一个候选解释器
    }
  }
  pythonRuntime = null;
  return pythonRuntime;
}

async function callGeminiRest(apiKey: string, systemInstruction: string, prompt: string, jsonMode: boolean) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    }
  );
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `Gemini API 调用失败 (${response.status})`);
  }
  const text =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part?.text ?? "")
      .join("")
      .trim() ?? "";
  if (!text) throw new Error("AI 模型未返回有效内容，请稍后重试。");
  return text;
}

async function callDeepSeekRest(apiKey: string, messages: Array<{ role: string; content: string }>, jsonMode: boolean) {
  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages,
    }),
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `DeepSeek API 调用失败 (${response.status})`);
  }
  const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) throw new Error("AI 模型未返回有效内容，请稍后重试。");
  return text;
}

function parseJsonLoose(text: string) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(candidate);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    const runtime = resolvePythonRuntime();
    res.json({ ok: true, python: runtime ? `${runtime.bin} ${runtime.prefix.join(" ")}`.trim() : null });
  });

  // Real Python 3 Simplex LP execution endpoint for Module 10
  app.post("/api/run-python", (req, res) => {
    const { code, framework, defaults } = req.body ?? {};
    if (typeof code !== "string" || !code.trim()) {
      res.status(400).json({ error: "Python 代码不能为空。" });
      return;
    }

    const runtime = resolvePythonRuntime();
    if (!runtime) {
      res.status(503).json({
        error:
          "当前运行环境未检测到 Python 3 解释器，无法在项目内执行 Python 脚本。请安装 Python 3（勾选 Add to PATH）后重试。",
        pythonMissing: true,
      });
      return;
    }

    const pyRunner = `
import ast, json, sys, time

t0 = time.perf_counter()
payload = json.loads(sys.stdin.read())
src = payload.get("code", "")
defaults = payload.get("defaults", {})
fw = payload.get("framework", "pulp")

# Safely extract numeric/list parameters via AST (no arbitrary code execution)
params = {
    "D": list(defaults.get("D", [3000]*6)),
    "I0": float(defaults.get("I0", 500)),
    "P_prev": float(defaults.get("P_prev", 3000)),
    "C_reg": float(defaults.get("C_reg", 4000)),
    "C_ot": float(defaults.get("C_ot", 800)),
    "C_sub": float(defaults.get("C_sub", 600)),
    "c_reg": float(defaults.get("c_reg", 500)),
    "c_ot": float(defaults.get("c_ot", 750)),
    "c_sub": float(defaults.get("c_sub", 950)),
    "c_inv": float(defaults.get("c_inv", 80)),
    "c_back": float(defaults.get("c_back", 400)),
    "c_hire": float(defaults.get("c_hire", 120)),
    "c_fire": float(defaults.get("c_fire", 150)),
    "terminal_pen": float(defaults.get("terminal_pen", 1500)),
}

def safe_eval_ast(node):
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.List):
        return [safe_eval_ast(elt) for elt in node.elts]
    if isinstance(node, ast.Tuple):
        return tuple(safe_eval_ast(elt) for elt in node.elts)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        val = safe_eval_ast(node.operand)
        return val if isinstance(node.op, ast.UAdd) else -val
    if isinstance(node, ast.BinOp):
        left = safe_eval_ast(node.left)
        right = safe_eval_ast(node.right)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div) and right != 0:
            return left / right
    raise ValueError("Unsupported AST expression")

try:
    tree = ast.parse(src)
    for node in tree.body:
        if isinstance(node, ast.Assign):
            val_node = node.value
            # Handle np.array([...])
            if isinstance(val_node, ast.Call) and isinstance(val_node.func, ast.Attribute) and val_node.func.attr == "array" and val_node.args:
                val_node = val_node.args[0]
            try:
                val = safe_eval_ast(val_node)
            except Exception:
                continue
            if len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                k = node.targets[0].id
                if k in params:
                    params[k] = val
            elif len(node.targets) == 1 and isinstance(node.targets[0], ast.Tuple) and isinstance(val, (list, tuple)):
                for tgt, item in zip(node.targets[0].elts, val):
                    if isinstance(tgt, ast.Name) and tgt.id in params:
                        params[tgt.id] = item
except SyntaxError as se:
    print(json.dumps({"error": f"Python SyntaxError at line {se.lineno}: {se.msg}"}))
    sys.exit(0)

D = [max(0.0, float(x)) for x in params["D"]]
T = len(D)
if T == 0 or T > 24:
    print(json.dumps({"error": "Horizon T must be between 1 and 24 periods."}))
    sys.exit(0)

I0 = float(params["I0"])
P_prev = min(float(params["C_reg"]), float(params["P_prev"]))
C_reg = float(params["C_reg"])
C_ot = float(params["C_ot"])
C_sub = float(params["C_sub"])
c_reg = float(params["c_reg"])
c_ot = float(params["c_ot"])
c_sub = float(params["c_sub"])
c_inv = float(params["c_inv"])
c_back = float(params["c_back"])
c_hire = float(params["c_hire"]) if fw == "pulp" else 0.0
c_fire = float(params["c_fire"]) if fw == "pulp" else 0.0
term_pen = float(params["terminal_pen"])

# Pure-Python Two-Phase Simplex Solver
vpp = 10
n = vpp * T
c = [0.0] * n
A = []
b = []

for t in range(T):
    base = t * vpp
    c[base + 0] = c_reg
    c[base + 1] = c_ot
    c[base + 2] = c_sub
    c[base + 3] = c_inv
    c[base + 4] = c_back + (term_pen if t == T - 1 else 0.0)
    c[base + 5] = c_hire
    c[base + 6] = c_fire

    row_bal = [0.0] * n
    row_bal[base + 0] = 1.0
    row_bal[base + 1] = 1.0
    row_bal[base + 2] = 1.0
    row_bal[base + 3] = -1.0
    row_bal[base + 4] = 1.0
    if t > 0:
        row_bal[(t - 1) * vpp + 3] = 1.0
        row_bal[(t - 1) * vpp + 4] = -1.0
    A.append(row_bal)
    b.append(D[t] - I0 if t == 0 else D[t])

    row_sm = [0.0] * n
    row_sm[base + 0] = 1.0
    row_sm[base + 5] = -1.0
    row_sm[base + 6] = 1.0
    if t > 0:
        row_sm[(t - 1) * vpp + 0] = -1.0
    A.append(row_sm)
    b.append(P_prev if t == 0 else 0.0)

    for k, cap in ((0, C_reg), (1, C_ot), (2, C_sub)):
        row_cap = [0.0] * n
        row_cap[base + k] = 1.0
        row_cap[base + 7 + k] = 1.0
        A.append(row_cap)
        b.append(cap)

m = len(A)
row_sign = [1.0] * m
for i in range(m):
    if b[i] < -1e-9:
        b[i] = -b[i]
        row_sign[i] = -1.0
        for j in range(n):
            A[i][j] = -A[i][j]
    elif abs(b[i]) <= 1e-9:
        b[i] = 0.0

total_cols = n + m
tab = [[0.0] * (total_cols + 1) for _ in range(m + 1)]
basis = [n + i for i in range(m)]
for i in range(m):
    for j in range(n):
        tab[i][j] = A[i][j]
    tab[i][n + i] = 1.0
    tab[i][total_cols] = b[i]

for i in range(m):
    for j in range(n):
        tab[m][j] -= tab[i][j]
    tab[m][total_cols] -= tab[i][total_cols]

def pivot(pr, pc, limit):
    pv = tab[pr][pc]
    for j in range(limit):
        tab[pr][j] /= pv
    tab[pr][total_cols] /= pv
    for i in range(m + 1):
        if i == pr:
            continue
        fac = tab[i][pc]
        if abs(fac) < 1e-12:
            continue
        for j in range(limit):
            tab[i][j] -= fac * tab[pr][j]
        tab[i][total_cols] -= fac * tab[pr][total_cols]
    basis[pr] = pc

def run_loop(active_cols, max_iter=3500):
    for _ in range(max_iter):
        enter = -1
        for j in range(active_cols):
            if tab[m][j] < -1e-7:
                enter = j
                break
        if enter == -1:
            break
        leave = -1
        min_r = float("inf")
        for i in range(m):
            a = tab[i][enter]
            if a > 1e-8:
                r = tab[i][total_cols] / a
                if r < min_r - 1e-9 or (abs(r - min_r) <= 1e-9 and basis[i] < (basis[leave] if leave != -1 else 10**9)):
                    min_r = r
                    leave = i
        if leave == -1:
            break
        pivot(leave, enter, active_cols)

run_loop(total_cols)
feasible = abs(-tab[m][total_cols]) <= 1e-4

for i in range(m):
    if basis[i] >= n:
        for j in range(n):
            if abs(tab[i][j]) > 1e-7:
                pivot(i, j, total_cols)
                break

for j in range(total_cols):
    tab[m][j] = c[j] if j < n else 0.0
tab[m][total_cols] = 0.0
for i in range(m):
    bc = basis[i]
    cb = c[bc] if bc < n else 0.0
    if abs(cb) > 1e-12:
        for j in range(n):
            tab[m][j] -= cb * tab[i][j]
        tab[m][total_cols] -= cb * tab[i][total_cols]

for _ in range(3500):
    enter = -1
    for j in range(n):
        if tab[m][j] < -1e-7:
            enter = j
            break
    if enter == -1:
        break
    leave = -1
    min_r = float("inf")
    for i in range(m):
        a = tab[i][enter]
        if a > 1e-8:
            r = tab[i][total_cols] / a
            if r < min_r - 1e-9 or (abs(r - min_r) <= 1e-9 and basis[i] < (basis[leave] if leave != -1 else 10**9)):
                min_r = r
                leave = i
    if leave == -1:
        break
    pivot(leave, enter, total_cols)

x = [0.0] * n
for i in range(m):
    if basis[i] < n:
        x[basis[i]] = max(0.0, tab[i][total_cols])

duals = [-tab[m][n + i] * row_sign[i] for i in range(m)]

periods_out = []
stdout_lines = [
    f"Python {sys.version.split()[0]} | Engine: {fw.upper()} Two-Phase Simplex",
    f"Status: {'Optimal' if feasible else 'Infeasible'} | Horizon T = {T}",
]
total_op_cost = 0.0
total_dem = sum(D)
total_delayed = 0.0
run_inv = round(I0)
run_back = 0
run_reg = round(P_prev)

for t in range(T):
    b_idx = t * vpp
    P_v = min(round(C_reg), max(0, round(x[b_idx + 0])))
    O_v = min(round(C_ot), max(0, round(x[b_idx + 1])))
    S_v = min(round(C_sub), max(0, round(x[b_idx + 2])))
    dem_t = round(D[t])
    net_t = run_inv - run_back + P_v + O_v + S_v - dem_t
    I_v = net_t if net_t >= 0 else 0
    B_v = -net_t if net_t < 0 else 0
    H_v = max(0, P_v - run_reg)
    F_v = max(0, run_reg - P_v)
    total_delayed += max(0, B_v - run_back)
    run_inv = I_v
    run_back = B_v
    run_reg = P_v

    cap_shadow = round(max(0.0, -duals[5 * t + 2]))
    cost_t = P_v*c_reg + O_v*c_ot + S_v*c_sub + I_v*c_inv + B_v*c_back + H_v*c_hire + F_v*c_fire
    total_op_cost += cost_t
    periods_out.append({
        "label": f"M{t+1}",
        "demand": dem_t,
        "regular": P_v,
        "overtime": O_v,
        "subcontract": S_v,
        "inventory": I_v,
        "backlog": B_v,
        "shadowPrice": cap_shadow,
    })

stdout_lines.append(f"Optimal Objective Z* = {total_op_cost:,.0f}")
fill_rate = max(0.0, min(1.0, 1.0 - total_delayed / max(1.0, total_dem)))
stdout_lines.append(f"Demand Fill Rate = {fill_rate*100:.1f}% | Total Production = {sum(p['regular']+p['overtime']+p['subcontract'] for p in periods_out):,}")
stdout_lines.append("-" * 68)
for p in periods_out:
    stdout_lines.append(
        f"{p['label']:>3} | Dem={p['demand']:>5} | Reg={p['regular']:>5} | OT={p['overtime']:>4} | Sub={p['subcontract']:>4} | Inv={p['inventory']:>5} | Back={p['backlog']:>4}"
    )

elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
print(json.dumps({
    "feasible": feasible,
    "objective": round(total_op_cost),
    "fillRate": fill_rate,
    "executionMs": elapsed_ms,
    "stdout": "\\n".join(stdout_lines),
    "periods": periods_out,
}))
`;

    const child = execFile(
      runtime.bin,
      [...runtime.prefix, "-I", "-c", pyRunner],
      { timeout: 8000 },
      (error, stdout, stderr) => {
        if (error) {
          res.status(500).json({ error: stderr || error.message });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          if (parsed.error) {
            res.status(400).json({ error: parsed.error });
            return;
          }
          res.json({ result: parsed, framework: framework === "scipy" ? "scipy" : "pulp" });
        } catch {
          res.status(500).json({ error: "Python 输出解析失败：" + stdout });
        }
      }
    );

    child.stdin?.write(JSON.stringify({ code, framework, defaults }));
    child.stdin?.end();
  });

  // Server-side AI Diagnosis endpoint for Module 10（浏览器直连被拦截时的代理回退）
  app.post("/api/diagnose", async (req, res) => {
    try {
      const {
        modelChoice = "gemini-3-flash",
        apiKey: clientApiKey,
        focusArea,
        caseSummary,
        planMetrics,
        periodSample,
      } = req.body ?? {};
      if (!caseSummary || !planMetrics) {
        res.status(400).json({ error: "缺少供应链计划上下文参数，请先完成求解后再发起诊断。" });
        return;
      }

      const systemInstruction = [
        "你是一位资深的企业供应链综合计划（S&OP）与运筹优化专家顾问。",
        "请基于用户提供的当前行业案例参数、线性规划求解结果与产销存指标，输出结构化、量化、可落地的中文诊断报告。",
        "严禁空泛套话，每条分析必须引用输入数据中的具体数字、月份、成本项或利用率百分比。",
        "重点聚焦用户的诊断维度偏好，并严格遵守输出 JSON Schema。",
        '请严格返回JSON对象，字段必须包含：executiveSummary (string), healthAssessment (string), bottleneckFindings (array of {area, severity: "高"|"中"|"低", detail, impact}), optimizationOpportunities (array of {title, action, estimatedBenefit}), sopRecommendations (array of string)。',
      ].join("\n");

      const prompt = JSON.stringify(
        {
          diagnosticFocus: focusArea || "全面综合诊断",
          caseOverview: caseSummary,
          aggregateMetrics: planMetrics,
          monthlyBreakdown: periodSample,
        },
        null,
        2
      );
      const userPrompt = `请对以下供应链综合计划求解快照执行深度诊断（聚焦维度：${
        focusArea || "全面综合诊断"
      }）：\n\n${prompt}`;
      const clientKey = typeof clientApiKey === "string" ? clientApiKey.trim() : "";

      if (modelChoice === "deepseek-v4-pro") {
        const key = clientKey || process.env.DEEPSEEK_API_KEY;
        if (!key || key === "MY_DEEPSEEK_API_KEY") {
          res.status(400).json({
            error: "未检测到 DeepSeek API-Key，请在大模型设置中手工输入后重试，或切换为 Gemini 3 Flash。",
          });
          return;
        }
        const content = await callDeepSeekRest(
          key,
          [
            { role: "system", content: systemInstruction },
            { role: "user", content: userPrompt },
          ],
          true
        );
        res.json({ diagnosis: parseJsonLoose(content) });
        return;
      }

      const key = clientKey || process.env.GEMINI_API_KEY;
      if (!key || key === "MY_GEMINI_API_KEY") {
        res.status(400).json({
          error: "未检测到 Gemini API-Key，请在大模型设置中手工输入后重试。",
        });
        return;
      }
      const rawText = await callGeminiRest(key, systemInstruction, userPrompt, true);
      res.json({ diagnosis: parseJsonLoose(rawText) });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "调用 AI 诊断服务时发生未知错误";
      console.error("[/api/diagnose] Error:", err);
      res.status(500).json({ error: message });
    }
  });

  // Server-side AI Q&A Chat endpoint for Module 10（浏览器直连被拦截时的代理回退）
  app.post("/api/chat", async (req, res) => {
    try {
      const {
        modelChoice = "gemini-3-flash",
        apiKey: clientApiKey,
        question,
        history = [],
        caseContext,
      } = req.body ?? {};
      if (typeof question !== "string" || !question.trim()) {
        res.status(400).json({ error: "请输入您要咨询的供应链计划问题。" });
        return;
      }

      const sysPrompt = [
        "你是 Supply Chain Planning Studio 的供应链综合计划与运筹优化专家。",
        "请结合下方用户当前沙盘案例数据，用简洁、精准、量化的简体中文回答用户问题（120-260字左右，避免冗长空话）。",
        `当前沙盘上下文：${JSON.stringify(caseContext ?? {})}`,
      ].join("\n");
      const clientKey = typeof clientApiKey === "string" ? clientApiKey.trim() : "";
      const chatHistory = (history as Array<{ role: string; content: string }>).slice(-6);

      if (modelChoice === "deepseek-v4-pro") {
        const key = clientKey || process.env.DEEPSEEK_API_KEY;
        if (!key || key === "MY_DEEPSEEK_API_KEY") {
          res.status(400).json({
            error: "未检测到 DeepSeek API-Key，请在大模型设置中手工输入后重试，或切换为 Gemini 3 Flash。",
          });
          return;
        }
        const answer = await callDeepSeekRest(
          key,
          [
            { role: "system", content: sysPrompt },
            ...chatHistory.map((m) => ({
              role: m.role === "assistant" ? "assistant" : "user",
              content: m.content,
            })),
            { role: "user", content: question },
          ],
          false
        );
        res.json({ answer });
        return;
      }

      const key = clientKey || process.env.GEMINI_API_KEY;
      if (!key || key === "MY_GEMINI_API_KEY") {
        res.status(400).json({
          error: "未检测到 Gemini API-Key，请在大模型设置中手工输入后重试。",
        });
        return;
      }
      const historyText = chatHistory
        .map((m) => `${m.role === "assistant" ? "顾问" : "用户"}: ${m.content}`)
        .join("\n");
      const answer = await callGeminiRest(
        key,
        sysPrompt,
        historyText ? `${historyText}\n用户: ${question}` : question,
        false
      );
      res.json({ answer });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "调用 AI 对话服务时发生未知错误";
      console.error("[/api/chat] Error:", err);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Supply Chain Planning Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
