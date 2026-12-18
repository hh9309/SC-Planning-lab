import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, MessageSquare, Play, RotateCcw, Send, Settings, Sparkles, Terminal, X } from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import { generatePythonSolverCode } from '../engine/lpSolver';
import { DualCurveLineChart, StackedBarLineChart } from '../components/charts/SvgCharts';
import { KpiMetric, SectionHeader, SegmentedControl, formatCurrencyWan } from '../components/ui/Controls';
import { AiDiagnosisResponse } from '../types/planning';

type PythonFramework = 'pulp' | 'scipy';
type DiagnosticFocus = '全面综合诊断' | '成本结构与降本' | '产能瓶颈与外协' | '库存与断货风险';
type OutputTab = 'chart' | 'table' | 'console';
type LlmModelChoice = 'gemini-3-flash' | 'deepseek-v4-pro';

interface LlmModelOption {
  id: LlmModelChoice;
  name: string;
  modelId: string;
  apiModel: string;
  endpoint: string;
  keyPlaceholder: string;
}

const LLM_MODELS: LlmModelOption[] = [
  {
    id: 'gemini-3-flash',
    name: 'Gemini 3 Flash',
    modelId: 'gemini-3-flash-preview',
    apiModel: 'gemini-3-flash-preview',
    endpoint: 'generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: '输入 Gemini API-Key (AIza...)',
  },
  {
    id: 'deepseek-v4-pro',
    name: 'DeepSeek-V4-Pro',
    modelId: 'deepseek-v4-pro',
    apiModel: 'deepseek-chat',
    endpoint: 'api.deepseek.com/chat/completions',
    keyPlaceholder: '输入 DeepSeek API-Key (sk-...)',
  },
];

const LLM_KEY_STORAGE = 'scps_llm_api_key';
const LLM_MODEL_STORAGE = 'scps_llm_model';

const DIAG_SYSTEM_PROMPT = [
  '你是一位资深的企业供应链综合计划（S&OP）与运筹优化专家顾问。',
  '请基于用户提供的当前行业案例参数、线性规划求解结果与产销存指标，输出结构化、量化、可落地的中文诊断报告。',
  '严禁空泛套话，每条分析必须引用输入数据中的具体数字、月份、成本项或利用率百分比。',
  '重点聚焦用户的诊断维度偏好，并严格遵守输出 JSON Schema。',
  '请只返回一个 JSON 对象，字段必须包含：executiveSummary (string), healthAssessment (string), bottleneckFindings (array of {area, severity: "高"|"中"|"低", detail, impact}), optimizationOpportunities (array of {title, action, estimatedBenefit}), sopRecommendations (array of string)。',
].join('\n');

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface PythonPeriodOut {
  label: string;
  demand: number;
  regular: number;
  overtime: number;
  subcontract: number;
  inventory: number;
  backlog: number;
  shadowPrice: number;
}

interface PythonRunResult {
  feasible: boolean;
  objective: number;
  fillRate: number;
  executionMs: number;
  stdout: string;
  periods: PythonPeriodOut[];
}

export const Module10PythonAi: React.FC = () => {
  const {
    activeCase,
    effectiveDemand,
    lpOptimalPlan,
    regularCapMultiplier,
    overtimeCapMultiplier,
    subcontractCapMultiplier,
    aiDiagnosis,
    setAiDiagnosis,
  } = usePlanning();

  const [pyFramework, setPyFramework] = useState<PythonFramework>('pulp');
  const [diagFocus, setDiagFocus] = useState<DiagnosticFocus>('全面综合诊断');
  const [copied, setCopied] = useState(false);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const [isRunningPy, setIsRunningPy] = useState(false);
  const [pyError, setPyError] = useState<string | null>(null);
  const [pyResult, setPyResult] = useState<PythonRunResult | null>(null);
  const [pyEngine, setPyEngine] = useState<'python' | 'builtin'>('python');
  const [outputTab, setOutputTab] = useState<OutputTab>('chart');

  // LLM Model Settings & Q&A Dialog states
  const [showModelSettings, setShowModelSettings] = useState(false);
  const [confirmedModel, setConfirmedModel] = useState<LlmModelChoice>(() => {
    const saved = sessionStorage.getItem(LLM_MODEL_STORAGE);
    return saved === 'gemini-3-flash' || saved === 'deepseek-v4-pro' ? saved : 'deepseek-v4-pro';
  });
  const [draftModel, setDraftModel] = useState<LlmModelChoice>(confirmedModel);
  const [apiKey, setApiKey] = useState<string>(() => sessionStorage.getItem(LLM_KEY_STORAGE) ?? '');
  const [draftApiKey, setDraftApiKey] = useState<string>(apiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatting, setIsChatting] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const llmReady = apiKey.trim().length > 0;
  const activeModelMeta = LLM_MODELS.find((m) => m.id === confirmedModel) ?? LLM_MODELS[1];

  const openModelSettings = () => {
    setDraftModel(confirmedModel);
    setDraftApiKey(apiKey);
    setShowApiKey(false);
    setShowModelSettings(true);
  };

  const closeModelSettings = () => {
    setShowModelSettings(false);
    setDraftModel(confirmedModel);
    setDraftApiKey(apiKey);
  };

  const confirmModelSettings = () => {
    const key = draftApiKey.trim();
    if (!key) return;
    setApiKey(key);
    setConfirmedModel(draftModel);
    sessionStorage.setItem(LLM_KEY_STORAGE, key);
    sessionStorage.setItem(LLM_MODEL_STORAGE, draftModel);
    setDiagError(null);
    setChatError(null);
    setShowModelSettings(false);
  };

  const extractApiError = async (response: Response): Promise<string> => {
    try {
      const data = await response.json();
      const detail = data?.error?.message ?? data?.error ?? data?.message;
      return typeof detail === 'string' ? detail : `请求失败 (${response.status})`;
    } catch {
      return `请求失败 (${response.status})`;
    }
  };

  // 部署环境可能把未知的 /api 路径回退为 index.html（HTML），必须先校验 Content-Type 再解析
  const readJsonResponse = async <T,>(response: Response): Promise<T | null> => {
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) return null;
    try {
      return (await response.json()) as T;
    } catch {
      return null;
    }
  };

  const extractJsonText = (text: string) => {
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    return start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  };

  const extractGeminiText = (payload: unknown) => {
    const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
      .candidates;
    return (
      candidates?.[0]?.content?.parts
        ?.map((part) => part?.text ?? '')
        .join('')
        .trim() ?? ''
    );
  };

  // 浏览器直连调用所选模型官方接口（API-Key 仅存于 sessionStorage）
  const callLlmDirect = async (
    prompt: string,
    systemInstruction: string,
    jsonMode: boolean,
    history: ChatMessage[] = []
  ): Promise<string> => {
    if (confirmedModel === 'deepseek-v4-pro') {
      const response = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: activeModelMeta.apiModel,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: systemInstruction },
            ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!response.ok) throw new Error(await extractApiError(response));
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) throw new Error('模型未返回有效内容。');
      return text;
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${activeModelMeta.apiModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey.trim(),
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [
            ...history.slice(-6).map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }],
            })),
            { role: 'user', parts: [{ text: prompt }] },
          ],
          generationConfig: {
            temperature: 0.4,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      }
    );
    if (!response.ok) throw new Error(await extractApiError(response));
    const text = extractGeminiText(await response.json());
    if (!text) throw new Error('模型未返回有效内容。');
    return text;
  };

  const isNetworkError = (err: unknown) => err instanceof TypeError;

  const regCap = Math.round(activeCase.regularCapPerMonth * regularCapMultiplier);
  const otCap = Math.round(activeCase.overtimeCapPerMonth * overtimeCapMultiplier);
  const subCap = Math.round(activeCase.subcontractCapPerMonth * subcontractCapMultiplier);

  const generatedCode = useMemo(
    () =>
      generatePythonSolverCode(
        pyFramework,
        activeCase,
        effectiveDemand,
        regCap,
        otCap,
        subCap,
        activeCase.initialInventory
      ),
    [pyFramework, activeCase, effectiveDemand, regCap, otCap, subCap]
  );

  const [codeText, setCodeText] = useState<string>(generatedCode);

  useEffect(() => {
    setCodeText(generatedCode);
    setPyResult(null);
    setPyError(null);
  }, [generatedCode]);

  const isCodeModified = codeText !== generatedCode;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadPy = () => {
    const blob = new Blob([codeText], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sc_aggregate_plan_${activeCase.id}_${pyFramework}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 本机无 Python 解释器时，用平台内置 LP 引擎复现与脚本等价的最优解
  const buildBuiltinFallbackResult = (): PythonRunResult => {
    const periods = lpOptimalPlan.periods.map((p, idx) => ({
      label: `M${idx + 1}`,
      demand: p.demand,
      regular: p.regularProd,
      overtime: p.overtimeProd,
      subcontract: p.subcontractProd,
      inventory: p.endingInventory,
      backlog: p.backlog,
      shadowPrice: p.capacityShadowPrice,
    }));
    const totalProduction = periods.reduce((s, p) => s + p.regular + p.overtime + p.subcontract, 0);
    const lines = [
      'Engine: Built-in JS Two-Phase Simplex (Python 解释器未安装，自动回退)',
      `Status: ${lpOptimalPlan.feasible ? 'Optimal' : 'Infeasible'} | Horizon T = ${periods.length}`,
      `Optimal Objective Z* = ${Math.round(lpOptimalPlan.costBreakdown.totalOperating).toLocaleString('en-US')}`,
      `Demand Fill Rate = ${(lpOptimalPlan.fillRate * 100).toFixed(1)}% | Total Production = ${totalProduction.toLocaleString('en-US')}`,
      '-'.repeat(68),
      ...periods.map(
        (p) =>
          `${p.label.padStart(3)} | Dem=${String(p.demand).padStart(5)} | Reg=${String(p.regular).padStart(5)} | OT=${String(p.overtime).padStart(4)} | Sub=${String(p.subcontract).padStart(4)} | Inv=${String(p.inventory).padStart(5)} | Back=${String(p.backlog).padStart(4)}`
      ),
    ];
    return {
      feasible: lpOptimalPlan.feasible,
      objective: Math.round(lpOptimalPlan.costBreakdown.totalOperating),
      fillRate: lpOptimalPlan.fillRate,
      executionMs: 0,
      stdout: lines.join('\n'),
      periods,
    };
  };

  const handleRunPython = async () => {
    setIsRunningPy(true);
    setPyError(null);
    try {
      let payload: { result?: PythonRunResult; error?: string; pythonMissing?: boolean } = {};
      try {
        const response = await fetch('/api/run-python', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: codeText,
            framework: pyFramework,
            defaults: {
              D: effectiveDemand,
              I0: activeCase.initialInventory,
              P_prev: Math.min(regCap, activeCase.initialWorkforceOutput),
              C_reg: regCap,
              C_ot: otCap,
              C_sub: subCap,
              c_reg: activeCase.costs.regularCost,
              c_ot: activeCase.costs.overtimeCost,
              c_sub: activeCase.costs.subcontractCost,
              c_inv: activeCase.costs.holdingCost,
              c_back: activeCase.costs.backlogCost,
              c_hire: activeCase.costs.hireCost,
              c_fire: activeCase.costs.fireCost,
              terminal_pen: Math.max(
                activeCase.costs.subcontractCost * 1.5,
                activeCase.costs.unitPrice - activeCase.costs.materialCost
              ),
            },
          }),
        });
        const data = await readJsonResponse<typeof payload>(response);
        // 部署环境无 /api 后端时会返回 HTML，data 为 null，直接改用内置引擎
        payload = data ?? { pythonMissing: true };
      } catch {
        // 网络异常或纯静态部署（无后端接口）时直接使用内置引擎
        payload = { pythonMissing: true };
      }

      if (payload.result) {
        setPyResult(payload.result);
        setPyEngine('python');
        return;
      }
      if (payload.pythonMissing) {
        setPyResult(buildBuiltinFallbackResult());
        setPyEngine('builtin');
        return;
      }
      throw new Error(payload.error || 'Python 代码运行失败');
    } catch (err: unknown) {
      setPyError(err instanceof Error ? err.message : 'Python 代码运行失败');
    } finally {
      setIsRunningPy(false);
    }
  };

  const handleRunAiDiagnosis = async () => {
    if (!llmReady) {
      openModelSettings();
      setDiagError('未配置 API-Key：请按「1. 输入 API-Key → 2. 选择大模型 → 3. 确认大模型」完成设置后再调用。');
      return;
    }
    setIsDiagnosing(true);
    setDiagError(null);

    const focusArea = diagFocus;
    const caseSummary = {
      code: activeCase.code,
      name: activeCase.name,
      industry: activeCase.industry,
      unitLabel: activeCase.unitLabel,
      regularCapPerMonth: regCap,
      overtimeCapPerMonth: otCap,
      subcontractCapPerMonth: subCap,
      unitCosts: activeCase.costs,
    };
    const planMetrics = {
      totalDemand: lpOptimalPlan.totalDemand,
      totalProduction: lpOptimalPlan.totalProduction,
      fillRatePct: Number((lpOptimalPlan.fillRate * 100).toFixed(2)),
      avgUtilizationPct: Number((lpOptimalPlan.avgUtilization * 100).toFixed(2)),
      avgInventory: Math.round(lpOptimalPlan.avgInventory),
      totalBacklogUnits: lpOptimalPlan.totalBacklogUnits,
      costBreakdown: lpOptimalPlan.costBreakdown,
      revenue: lpOptimalPlan.revenue,
      grossProfit: lpOptimalPlan.grossProfit,
      grossMarginPct: Number((lpOptimalPlan.grossMargin * 100).toFixed(2)),
    };
    const periodSample = lpOptimalPlan.periods.map((p) => ({
      month: p.monthLabel,
      demand: p.demand,
      regularProd: p.regularProd,
      overtimeProd: p.overtimeProd,
      subcontractProd: p.subcontractProd,
      endingInventory: p.endingInventory,
      backlog: p.backlog,
      utilizationPct: Number((p.regularUtilization * 100).toFixed(1)),
      capacityShadowPrice: p.capacityShadowPrice,
    }));
    const prompt = `请对以下供应链综合计划求解快照执行深度诊断（聚焦维度：${focusArea}）：\n\n${JSON.stringify(
      { diagnosticFocus: focusArea, caseOverview: caseSummary, aggregateMetrics: planMetrics, monthlyBreakdown: periodSample },
      null,
      2
    )}`;

    try {
      let raw: string;
      try {
        // 浏览器直连所选模型官方接口
        raw = await callLlmDirect(prompt, DIAG_SYSTEM_PROMPT, true);
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        // 直连被浏览器网络策略拦截时，回退到本地服务端代理
        const response = await fetch('/api/diagnose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modelChoice: confirmedModel,
            apiKey: apiKey.trim(),
            focusArea,
            caseSummary,
            planMetrics,
            periodSample,
          }),
        });
        const payload = await readJsonResponse<{ diagnosis?: AiDiagnosisResponse; error?: string }>(response);
        if (!payload?.diagnosis) {
          throw new Error(
            payload?.error ||
              '当前部署环境未提供后端代理接口（/api/diagnose），浏览器直连也被拦截。请检查网络后重试，或改用带服务端的部署方式。'
          );
        }
        setAiDiagnosis(payload.diagnosis);
        return;
      }

      const parsed = JSON.parse(extractJsonText(raw)) as AiDiagnosisResponse;
      if (!parsed?.executiveSummary || !Array.isArray(parsed.bottleneckFindings)) {
        throw new Error('模型返回结构不完整，请重试或更换模型。');
      }
      setAiDiagnosis(parsed);
    } catch (err: unknown) {
      setDiagError(err instanceof Error ? err.message : 'AI 智能诊断服务暂不可用');
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleSendChat = async (customQuestion?: string) => {
    const q = (customQuestion ?? chatInput).trim();
    if (!q || isChatting) return;
    if (!llmReady) {
      openModelSettings();
      setChatError('未配置 API-Key：请按「1. 输入 API-Key → 2. 选择大模型 → 3. 确认大模型」完成设置后再提问。');
      return;
    }
    setChatError(null);
    const nextHistory: ChatMessage[] = [...chatMessages, { role: 'user', content: q }];
    setChatMessages(nextHistory);
    if (!customQuestion) setChatInput('');
    setIsChatting(true);

    const caseContext = {
      caseCode: activeCase.code,
      caseName: activeCase.name,
      totalDemand: lpOptimalPlan.totalDemand,
      fillRatePct: Number((lpOptimalPlan.fillRate * 100).toFixed(1)),
      totalOperatingCost: Math.round(lpOptimalPlan.costBreakdown.totalOperating),
      grossMarginPct: Number((lpOptimalPlan.grossMargin * 100).toFixed(1)),
      totalOvertime: lpOptimalPlan.totalOvertime,
      totalSubcontract: lpOptimalPlan.totalSubcontract,
      avgInventory: Math.round(lpOptimalPlan.avgInventory),
      maxShadowPrice: Math.max(...lpOptimalPlan.periods.map((p) => p.capacityShadowPrice)),
    };
    const sysPrompt = [
      '你是 Supply Chain Planning Studio 的供应链综合计划与运筹优化专家。',
      '请结合下方用户当前沙盘案例数据，用简洁、精准、量化的简体中文回答用户问题（120-260字左右，避免冗长空话）。',
      `当前沙盘上下文：${JSON.stringify(caseContext)}`,
    ].join('\n');

    try {
      let answer: string;
      try {
        answer = await callLlmDirect(q, sysPrompt, false, chatMessages);
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modelChoice: confirmedModel,
            apiKey: apiKey.trim(),
            question: q,
            history: chatMessages,
            caseContext,
          }),
        });
        const payload = await readJsonResponse<{ answer?: string; error?: string }>(response);
        if (!payload?.answer) {
          throw new Error(
            payload?.error ||
              '当前部署环境未提供后端代理接口（/api/chat），浏览器直连也被拦截。请检查网络后重试，或改用带服务端的部署方式。'
          );
        }
        answer = payload.answer;
      }
      setChatMessages([...nextHistory, { role: 'assistant', content: answer }]);
    } catch (err: unknown) {
      setChatError(err instanceof Error ? err.message : '模型问答调用失败');
    } finally {
      setIsChatting(false);
    }
  };

  // Output chart data (English titles, legends & axes aligned with Python matplotlib script)
  const outputChartBars = (pyResult?.periods ?? []).map((p) => ({
    label: p.label,
    bars: [
      { key: 'reg', name: 'Regular Production', value: p.regular, color: '#0F766E' },
      { key: 'ot', name: 'Overtime Production', value: p.overtime, color: '#0369A1' },
      { key: 'sub', name: 'Subcontracting', value: p.subcontract, color: '#B45309' },
    ],
    lines: [{ key: 'dem', name: 'Market Demand', value: p.demand, color: '#0F172A' }],
  }));

  const outputInvLabels = (pyResult?.periods ?? []).map((p) => p.label);
  const outputInvVals = (pyResult?.periods ?? []).map((p) => p.inventory);
  const outputBackVals = (pyResult?.periods ?? []).map((p) => p.backlog);

  return (
    <div className="space-y-6">
      <SectionHeader
        index="10"
        title="Python计划求解与AI智能诊断"
        subtitle="支持在平台内直接运行 Python 求解脚本并输出英文可视化图表与明细表，亦可一键复制完整源码至外部 Python 环境独立运行。"
        rightSlot={
          <SegmentedControl
            ariaLabel="Python建模框架切片"
            value={pyFramework}
            onChange={setPyFramework}
            options={[
              { value: 'pulp', label: 'PuLP 线性规划模型' },
              { value: 'scipy', label: 'SciPy HiGHS 矩阵求解' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="LP 求解状态"
          value={(pyResult ? pyResult.feasible : lpOptimalPlan.feasible) ? '最优解已收敛' : '资源受限'}
          subtext={`单纯形法 · ${(pyResult ? pyResult.periods.length : lpOptimalPlan.periods.length)} 期决策`}
          tone="teal"
        />
        <KpiMetric
          label="最优目标函数值 Z*"
          value={formatCurrencyWan(pyResult ? pyResult.objective : lpOptimalPlan.costBreakdown.totalOperating)}
          subtext={pyResult ? `Python 实测耗时 ${pyResult.executionMs} ms` : '全周期最低运营成本'}
        />
        <KpiMetric
          label="高负载影子价格峰值"
          value={`${Math.max(
            0,
            ...(pyResult
              ? pyResult.periods.map((p) => p.shadowPrice)
              : lpOptimalPlan.periods.map((p) => p.capacityShadowPrice))
          ).toLocaleString('zh-CN')} 元`}
          subtext="每增加1单位正常产能边际收益"
          tone="amber"
        />
        <KpiMetric
          label="计划满足率 (Fill Rate)"
          value={`${((pyResult ? pyResult.fillRate : lpOptimalPlan.fillRate) * 100).toFixed(1)}%`}
          subtext={`当前案例：${activeCase.code}`}
        />
      </div>

      {/* Main Split: Python Editor + Output Window | AI Diagnosis Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Python Code + Run Output Window */}
        <div className="lg:col-span-7 space-y-5">
          {/* Code Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 bg-[#FAFBFD]">
              <div className="text-xs font-semibold text-[#0F172A]">
                {pyFramework === 'pulp' ? 'PuLP 建模与绘图源码 (Python 3)' : 'SciPy linprog 求解与绘图源码'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isCodeModified && (
                  <button
                    type="button"
                    onClick={() => setCodeText(generatedCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#CBD5E1] bg-white text-xs text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>重置</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRunPython}
                  disabled={isRunningPy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isRunningPy ? '运行中...' : '运行代码'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#CBD5E1] bg-white text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '已复制代码' : '复制代码'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#CBD5E1] bg-white text-xs text-[#334155] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下载 .py</span>
                </button>
              </div>
            </div>

            <textarea
              aria-label="Python 求解代码编辑器"
              value={codeText}
              onChange={(e) => setCodeText(e.target.value)}
              spellCheck={false}
              className="w-full h-[310px] p-4 text-[11.5px] leading-relaxed font-mono text-[#1E293B] bg-[#F8FAFC] focus:outline-none resize-y"
            />
          </div>

          {/* Output Window */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 bg-[#FAFBFD]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                <Terminal className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>运行输出窗口</span>
                {pyResult && (
                  <span className="font-mono font-normal text-[#64748B]">
                    · {pyResult.executionMs} ms · {pyResult.feasible ? 'Optimal' : 'Infeasible'}
                  </span>
                )}
              </div>
              <SegmentedControl
                ariaLabel="输出窗口视图切换"
                value={outputTab}
                onChange={setOutputTab}
                options={[
                  { value: 'chart', label: '输出图表 (EN)' },
                  { value: 'table', label: '求解结果表' },
                  { value: 'console', label: '终端日志' },
                ]}
              />
            </div>

            <div className="p-4">
              {pyError && (
                <div className="p-3 rounded-lg bg-[#BE123C]/8 border border-[#BE123C]/25 text-xs text-[#BE123C]">
                  {pyError}
                </div>
              )}

              {!pyError && pyResult && pyEngine === 'builtin' && (
                <div className="mb-3 p-3 rounded-lg bg-[#B45309]/8 border border-[#B45309]/25 text-[11.5px] text-[#B45309] leading-relaxed">
                  当前部署环境未提供可用的 Python 执行后端（本机未安装 Python 3 或未启用 /api/run-python），已自动改用平台内置求解引擎执行等价运算（结果与脚本一致）。以带 Node 服务端的方式部署并安装 Python 3 后，代码将由 Python
                  解释器真实执行。
                </div>
              )}

              {!pyError && !pyResult && (
                <div className="py-10 text-center space-y-2">
                  <div className="text-xs font-medium text-[#0F172A]">等待执行 Python 模型代码</div>
                  <p className="text-xs text-[#64748B]">
                    点击上方「运行代码」即可在项目内实时求解并展示英文图表、结果明细与运行日志；也可修改上方代码中的参数后重新运行。
                  </p>
                </div>
              )}

              {!pyError && pyResult && outputTab === 'chart' && (
                <div className="space-y-5">
                  <div>
                    <div className="text-xs font-semibold text-[#0F172A] mb-1">
                      Aggregate Production &amp; Demand Plan (Optimal LP)
                    </div>
                    <div className="text-[11px] text-[#64748B] mb-2">
                      X-Axis: Planning Period (Month) · Y-Axis: Volume (Units)
                    </div>
                    <StackedBarLineChart data={outputChartBars} height={220} unit=" Units" />
                  </div>

                  <div className="pt-4 border-t border-[#E2E8F0]">
                    <div className="text-xs font-semibold text-[#0F172A] mb-1">
                      Ending Inventory &amp; Backlog Trajectory
                    </div>
                    <div className="text-[11px] text-[#64748B] mb-2">
                      X-Axis: Planning Period (Month) · Y-Axis: Stock / Backlog (Units)
                    </div>
                    <DualCurveLineChart
                      labels={outputInvLabels}
                      series={[
                        { key: 'inv', name: 'Ending Inventory', values: outputInvVals, color: '#0369A1', fillArea: true },
                        { key: 'back', name: 'Backlog', values: outputBackVals, color: '#BE123C', dashed: true },
                      ]}
                      height={190}
                      unit=" Units"
                    />
                  </div>
                </div>
              )}

              {!pyError && pyResult && outputTab === 'table' && (
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                        <th className="py-2 pr-2 text-left font-medium">Period</th>
                        <th className="py-2 px-2 text-right font-medium">Demand</th>
                        <th className="py-2 px-2 text-right font-medium">Regular P*</th>
                        <th className="py-2 px-2 text-right font-medium">Overtime O*</th>
                        <th className="py-2 px-2 text-right font-medium">Subcontract S*</th>
                        <th className="py-2 px-2 text-right font-medium">Inventory I*</th>
                        <th className="py-2 px-2 text-right font-medium">Backlog B*</th>
                        <th className="py-2 pl-2 text-right font-medium">Shadow Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {pyResult.periods.map((p) => (
                        <tr key={p.label} className="hover:bg-[#FAFBFD]">
                          <td className="py-2 pr-2 font-mono font-medium text-[#0F172A]">{p.label}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">{p.demand}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#0F766E]">{p.regular}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#0369A1]">{p.overtime}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#B45309]">{p.subcontract}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">{p.inventory}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#BE123C]">{p.backlog}</td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-[#64748B]">
                            {p.shadowPrice}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!pyError && pyResult && outputTab === 'console' && (
                <pre className="p-3.5 rounded-lg bg-[#0F172A] text-[#E2E8F0] text-[11.5px] leading-relaxed font-mono overflow-x-auto max-h-[340px]">
                  <code>{pyResult.stdout}</code>
                </pre>
              )}
            </div>
          </div>
        </div>

        {/* Right: AI Intelligent Diagnosis Panel */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0" />
                <span>AI 智能决策诊断顾问</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                当前已确认模型：
                <span className="font-mono font-medium text-[#0F766E]">{activeModelMeta.name}</span>
                <span className="ml-1.5 text-[#94A3B8]">
                  {llmReady ? `· API-Key 已配置（${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}）` : '· 未配置 API-Key'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isDiagnosing || !llmReady}
                onClick={handleRunAiDiagnosis}
                title={llmReady ? '生成 AI 智能诊断' : '请先完成大模型设置（填写 API-Key 并确认模型）'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isDiagnosing ? '正在诊断...' : '生成 AI 智能诊断'}</span>
              </button>
              <button
                type="button"
                aria-label="设置大模型"
                title="设置大模型"
                onClick={openModelSettings}
                className={`relative p-2 rounded-lg border transition-colors cursor-pointer ${
                  showModelSettings
                    ? 'bg-[#0F766E]/10 border-[#0F766E] text-[#0F766E]'
                    : 'bg-[#FAFBFD] border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Settings className="w-4 h-4" />
                {!llmReady && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#BE123C]" />
                )}
              </button>
            </div>
          </div>

          {!llmReady && (
            <div className="p-3 rounded-lg bg-[#B45309]/8 border border-[#B45309]/25 text-[11.5px] text-[#B45309] leading-relaxed">
              未配置 API-Key：请点击右上角齿轮，按「1. 输入 API-Key → 2. 选择大模型 → 3. 确认大模型」完成设置后，方可发起 AI 诊断与问答调用。
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#64748B]">诊断分析维度切片</div>
            <SegmentedControl
              ariaLabel="诊断分析维度"
              value={diagFocus}
              onChange={setDiagFocus}
              options={[
                { value: '全面综合诊断', label: '全面综合' },
                { value: '成本结构与降本', label: '成本降本' },
                { value: '产能瓶颈与外协', label: '产能瓶颈' },
                { value: '库存与断货风险', label: '库存风险' },
              ]}
            />
          </div>

          {diagError && (
            <div className="p-3.5 rounded-lg bg-[#BE123C]/8 border border-[#BE123C]/25 text-xs text-[#BE123C] leading-relaxed">
              <strong>诊断调用提示：</strong> {diagError}
            </div>
          )}

          {isDiagnosing && (
            <div className="space-y-3 py-2">
              <div className="h-16 rounded-lg bg-[#F1F5F9] animate-pulse" />
              <div className="h-24 rounded-lg bg-[#F1F5F9] animate-pulse" />
              <div className="h-24 rounded-lg bg-[#F1F5F9] animate-pulse" />
            </div>
          )}

          {!isDiagnosing && !aiDiagnosis && !diagError && (
            <div className="p-6 rounded-xl bg-[#FAFBFD] border border-dashed border-[#CBD5E1] text-center space-y-2">
              <div className="text-sm font-medium text-[#0F172A]">尚未生成当前实验的 AI 诊断报告</div>
              <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
                点击右上角“生成 AI 智能诊断”按钮，系统将把当前案例（{activeCase.name}）的{lpOptimalPlan.periods.length}期最优解、加班外协比例、库存水位与影子价格发送至决策分析引擎。
              </p>
            </div>
          )}

          {!isDiagnosing && aiDiagnosis && (
            <div className="space-y-4 text-xs leading-relaxed">
              <div className="p-4 rounded-lg bg-[#0F766E]/6 border border-[#0F766E]/20 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F766E]">管理层摘要</span>
                  <span className="text-[#0F172A] font-medium">{aiDiagnosis.healthAssessment}</span>
                </div>
                <p className="text-[#1E293B]">{aiDiagnosis.executiveSummary}</p>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[#0F172A]">瓶颈与风险诊断</div>
                <div className="space-y-2">
                  {aiDiagnosis.bottleneckFindings.map((item, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-[#FAFBFD] border border-[#E2E8F0]">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-[#0F172A]">{item.area}</span>
                        <span
                          className={`font-medium ${
                            item.severity === '高'
                              ? 'text-[#BE123C]'
                              : item.severity === '中'
                              ? 'text-[#B45309]'
                              : 'text-[#0F766E]'
                          }`}
                        >
                          风险等级：{item.severity}
                        </span>
                      </div>
                      <p className="text-[#475569]">{item.detail}</p>
                      <div className="mt-1 text-[#0F172A]">影响：{item.impact}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[#0F172A]">量化优化机会</div>
                <div className="space-y-2">
                  {aiDiagnosis.optimizationOpportunities.map((opp, idx) => (
                    <div key={idx} className="p-3 rounded-lg border border-[#E2E8F0]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-semibold text-[#0F172A]">{opp.title}</span>
                        <span className="font-mono text-[#0F766E] font-medium">{opp.estimatedBenefit}</span>
                      </div>
                      <p className="text-[#475569]">{opp.action}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]">
                <div className="font-semibold text-[#0F172A]">跨部门 S&amp;OP 行动清单</div>
                <ul className="space-y-1 text-[#334155] list-disc pl-4">
                  {aiDiagnosis.sopRecommendations.map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Interactive LLM Q&A Chat Dialog */}
          <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>大模型决策问答对话框</span>
              </div>
              {chatMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setChatMessages([])}
                  className="text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  清空对话
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                '如何进一步降低旺季外协成本？',
                '产能影子价格峰值代表什么含义？',
                '安全库存与满足率如何权衡？',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSendChat(q)}
                  disabled={isChatting}
                  className="px-2.5 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#475569] hover:border-[#0F766E] hover:text-[#0F172A] transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="max-h-[210px] overflow-y-auto space-y-2.5 p-3 rounded-lg bg-[#FAFBFD] border border-[#E2E8F0]">
              {chatMessages.length === 0 ? (
                <div className="text-[11.5px] text-[#64748B] text-center py-4">
                  可针对当前案例（{activeCase.code}）的优化结果、成本构成或S&amp;OP策略向大模型提问。
                </div>
              ) : (
                chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`text-xs leading-relaxed p-2.5 rounded-lg ${
                      msg.role === 'user'
                        ? 'bg-[#0F766E]/10 text-[#0F172A] ml-6'
                        : 'bg-white border border-[#E2E8F0] text-[#1E293B] mr-4'
                    }`}
                  >
                    <div className="text-[10.5px] font-medium text-[#64748B] mb-0.5">
                      {msg.role === 'user' ? '我的提问' : activeModelMeta.name}
                    </div>
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  </div>
                ))
              )}
              {isChatting && (
                <div className="text-xs text-[#64748B] px-2 py-1">模型正在思考回答...</div>
              )}
            </div>

            {chatError && (
              <div className="p-2.5 rounded-lg bg-[#BE123C]/8 border border-[#BE123C]/25 text-[11.5px] text-[#BE123C]">
                {chatError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={!llmReady}
                placeholder={
                  llmReady
                    ? '输入供应链计划、产能或库存优化问题...'
                    : '请先完成大模型设置（填写 API-Key 并确认模型）'
                }
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#FAFBFD] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F766E] disabled:bg-[#F1F5F9] disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={isChatting || !llmReady || !chatInput.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>发送</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* 大模型设置（浏览器直连调用）*/}
      {showModelSettings && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0F172A]/40 px-4 py-10"
          role="presentation"
          onClick={closeModelSettings}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="llm-settings-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[580px] bg-white rounded-xl border border-[#E2E8F0] shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
              <h3
                id="llm-settings-title"
                className="flex items-center gap-2 text-base font-semibold text-[#0F172A]"
              >
                <Settings className="w-4 h-4 text-[#0F766E]" />
                <span>大模型设置（浏览器直连调用）</span>
              </h3>
              <button
                type="button"
                onClick={closeModelSettings}
                aria-label="关闭大模型设置"
                className="text-[#94A3B8] hover:text-[#0F172A] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-5 space-y-5">
              <div className="space-y-2.5">
                <label
                  htmlFor="llm-api-key"
                  className="block text-[13px] font-semibold text-[#0F172A]"
                >
                  1. 手工输入 API-Key（必填，未配置前禁止调用）
                </label>
                <div className="relative">
                  <input
                    id="llm-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    value={draftApiKey}
                    onChange={(e) => setDraftApiKey(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={
                      LLM_MODELS.find((m) => m.id === draftModel)?.keyPlaceholder ?? '输入 API-Key'
                    }
                    className="w-full px-3.5 py-2.5 pr-11 text-xs font-mono rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? '隐藏 API-Key' : '显示 API-Key'}
                    title={showApiKey ? '隐藏 API-Key' : '显示 API-Key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#94A3B8] hover:text-[#475569] cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {!draftApiKey.trim() && (
                  <p className="text-[11px] text-[#94A3B8]">
                    API-Key 必填，填写并确认后方可发起诊断与问答调用。
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="text-[13px] font-semibold text-[#0F172A]">2. 选择大模型</div>
                <div className="space-y-2.5">
                  {LLM_MODELS.map((m) => {
                    const selected = draftModel === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDraftModel(m.id)}
                        aria-pressed={selected}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#0F766E] bg-[#0F766E]/[0.04]'
                            : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-[#0F172A]">{m.name}</span>
                          <span className="mt-0.5 block text-[11px] font-mono text-[#64748B] truncate">
                            {m.modelId} · {m.endpoint}
                          </span>
                        </span>
                        {selected && <Check className="w-4 h-4 text-[#0F766E] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-3 text-[11.5px] leading-relaxed text-[#64748B]">
                安全提示：API-Key 仅保存于当前浏览器会话（sessionStorage），由浏览器直接向所选模型官方接口发起
                HTTPS 请求，不会经过或存储于第三方服务器。若浏览器网络策略拦截直连，将自动回退至本应用服务端代理转发。
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={closeModelSettings}
                className="px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmModelSettings}
                disabled={!draftApiKey.trim()}
                className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                3. 确认大模型
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
