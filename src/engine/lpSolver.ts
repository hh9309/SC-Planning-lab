import { CostParameters, IndustryCase, PeriodPlanResult, PlanSummary, PlanningStrategy } from '../types/planning';

/**
 * Pure TypeScript Two-Phase Simplex LP Solver for Aggregate Production Planning.
 * Solves: min c^T x subject to A x = b, x >= 0
 */
interface SimplexResult {
  feasible: boolean;
  optimalValue: number;
  x: number[];
  duals: number[];
}

function solveSimplex(
  c: number[],
  A: number[][],
  b: number[]
): SimplexResult {
  const m = A.length;
  const n = c.length;

  // Normalize rows so b[i] >= 0
  const normA = A.map((row) => [...row]);
  const normB = [...b];
  const rowSign = new Array(m).fill(1);
  for (let i = 0; i < m; i++) {
    if (normB[i] < -1e-9) {
      normB[i] = -normB[i];
      rowSign[i] = -1;
      for (let j = 0; j < n; j++) {
        normA[i][j] = -normA[i][j];
      }
    } else if (Math.abs(normB[i]) <= 1e-9) {
      normB[i] = 0;
    }
  }

  // Add artificial variables for every row so we have an immediate identity basis
  const totalCols = n + m;
  const tableau: number[][] = Array.from({ length: m + 1 }, () => new Array(totalCols + 1).fill(0));
  const basis: number[] = new Array(m);

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      tableau[i][j] = normA[i][j];
    }
    tableau[i][n + i] = 1; // artificial variable
    tableau[i][totalCols] = normB[i];
    basis[i] = n + i;
  }

  // Phase I objective: minimize sum of artificial variables
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      tableau[m][j] -= tableau[i][j];
    }
    tableau[m][totalCols] -= tableau[i][totalCols];
  }

  const pivot = (pRow: number, pCol: number, colLimit: number) => {
    const pVal = tableau[pRow][pCol];
    if (Math.abs(pVal) < 1e-12) return;
    for (let j = 0; j <= colLimit; j++) {
      if (j === colLimit) {
        tableau[pRow][totalCols] /= pVal;
      } else {
        tableau[pRow][j] /= pVal;
      }
    }
    for (let i = 0; i <= m; i++) {
      if (i === pRow) continue;
      const factor = tableau[i][pCol];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = 0; j < colLimit; j++) {
        tableau[i][j] -= factor * tableau[pRow][j];
      }
      tableau[i][totalCols] -= factor * tableau[pRow][totalCols];
    }
    basis[pRow] = pCol;
  };

  const runSimplexLoop = (activeCols: number, maxIter = 2500) => {
    for (let iter = 0; iter < maxIter; iter++) {
      // Bland's rule: first column with reduced cost < -1e-7
      let enterCol = -1;
      let mostNeg = -1e-7;
      for (let j = 0; j < activeCols; j++) {
        if (tableau[m][j] < mostNeg) {
          mostNeg = tableau[m][j];
          enterCol = j;
          break; // Bland's rule prevents cycling
        }
      }
      if (enterCol === -1) break;

      let leaveRow = -1;
      let minRatio = Infinity;
      for (let i = 0; i < m; i++) {
        const a = tableau[i][enterCol];
        if (a > 1e-8) {
          const ratio = tableau[i][totalCols] / a;
          if (ratio < minRatio - 1e-9 || (Math.abs(ratio - minRatio) <= 1e-9 && basis[i] < (leaveRow === -1 ? Infinity : basis[leaveRow]))) {
            minRatio = ratio;
            leaveRow = i;
          }
        }
      }
      if (leaveRow === -1) {
        // Unbounded
        return false;
      }
      pivot(leaveRow, enterCol, activeCols);
    }
    return true;
  };

  runSimplexLoop(totalCols);

  const phase1Obj = -tableau[m][totalCols];
  if (Math.abs(phase1Obj) > 1e-4) {
    return { feasible: false, optimalValue: Infinity, x: new Array(n).fill(0), duals: new Array(m).fill(0) };
  }

  // Drive out any remaining degenerate artificial variable in basis if possible
  for (let i = 0; i < m; i++) {
    if (basis[i] >= n) {
      for (let j = 0; j < n; j++) {
        if (Math.abs(tableau[i][j]) > 1e-7) {
          pivot(i, j, totalCols);
          break;
        }
      }
    }
  }

  // Phase II: set original objective row
  for (let j = 0; j < totalCols; j++) {
    tableau[m][j] = j < n ? c[j] : 0;
  }
  tableau[m][totalCols] = 0;

  for (let i = 0; i < m; i++) {
    const bCol = basis[i];
    const cb = bCol < n ? c[bCol] : 0;
    if (Math.abs(cb) > 1e-12) {
      for (let j = 0; j < n; j++) {
        tableau[m][j] -= cb * tableau[i][j];
      }
      tableau[m][totalCols] -= cb * tableau[i][totalCols];
    }
  }

  // Run Phase II only over original n variables (and keep artificial columns untouched)
  for (let iter = 0; iter < 3000; iter++) {
    let enterCol = -1;
    for (let j = 0; j < n; j++) {
      if (tableau[m][j] < -1e-7) {
        enterCol = j;
        break;
      }
    }
    if (enterCol === -1) break;

    let leaveRow = -1;
    let minRatio = Infinity;
    for (let i = 0; i < m; i++) {
      const a = tableau[i][enterCol];
      if (a > 1e-8) {
        const ratio = tableau[i][totalCols] / a;
        if (ratio < minRatio - 1e-9 || (Math.abs(ratio - minRatio) <= 1e-9 && basis[i] < (leaveRow === -1 ? Infinity : basis[leaveRow]))) {
          minRatio = ratio;
          leaveRow = i;
        }
      }
    }
    if (leaveRow === -1) break;
    // Pivot across all totalCols so duals in artificial columns stay exact!
    const pVal = tableau[leaveRow][enterCol];
    for (let j = 0; j < totalCols; j++) tableau[leaveRow][j] /= pVal;
    tableau[leaveRow][totalCols] /= pVal;
    for (let i = 0; i <= m; i++) {
      if (i === leaveRow) continue;
      const factor = tableau[i][enterCol];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = 0; j < totalCols; j++) tableau[i][j] -= factor * tableau[leaveRow][j];
      tableau[i][totalCols] -= factor * tableau[leaveRow][totalCols];
    }
    basis[leaveRow] = enterCol;
  }

  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) {
    if (basis[i] < n) {
      x[basis[i]] = Math.max(0, tableau[i][totalCols]);
    }
  }

  // Dual values: tableau[m][n + i] = 0 - pi_i (in normalized row form)
  const duals = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    duals[i] = -tableau[m][n + i] * rowSign[i];
  }

  return {
    feasible: true,
    optimalValue: -tableau[m][totalCols],
    x,
    duals,
  };
}

export interface SolvePlanOptions {
  caseData: IndustryCase;
  demand: number[];
  months: string[];
  strategy: PlanningStrategy;
  regularCapMultiplier?: number;
  overtimeCapMultiplier?: number;
  subcontractCapMultiplier?: number;
  allowBacklog?: boolean;
  safetyStockDays?: number;
  initialInventory?: number;
  initialWorkforceOutput?: number;
  costsOverride?: Partial<CostParameters>;
}

export function solvePlanningProblem(options: SolvePlanOptions): PlanSummary {
  const {
    caseData,
    demand,
    months,
    strategy,
    regularCapMultiplier = 1,
    overtimeCapMultiplier = 1,
    subcontractCapMultiplier = 1,
    allowBacklog = true,
    safetyStockDays = caseData.safetyStockDays,
    initialInventory = caseData.initialInventory,
    initialWorkforceOutput = caseData.initialWorkforceOutput,
    costsOverride,
  } = options;

  const T = demand.length;
  const costs: CostParameters = { ...caseData.costs, ...costsOverride };
  const regCap = Math.max(0, Math.round(caseData.regularCapPerMonth * regularCapMultiplier));
  const otCap = Math.max(0, Math.round(caseData.overtimeCapPerMonth * overtimeCapMultiplier));
  const subCap = Math.max(0, Math.round(caseData.subcontractCapPerMonth * subcontractCapMultiplier));

  const safetyTargets = demand.map((d) => Math.round((d / 30) * safetyStockDays));

  if (strategy === 'lp_optimal') {
    // Variables per period t (8 vars per period):
    // 0: P_t (regular)
    // 1: O_t (overtime)
    // 2: S_t (subcontract)
    // 3: I_t (ending inventory)
    // 4: B_t (ending backlog)
    // 5: H_t (regular prod ramp-up)
    // 6: F_t (regular prod ramp-down)
    // 7..9: slacks for P_t <= regCap, O_t <= otCap, S_t <= subCap (3 slacks per period)
    // Total vars = 10 * T
    const varsPerPeriod = 10;
    const numVars = varsPerPeriod * T;
    const c = new Array(numVars).fill(0);
    const A: number[][] = [];
    const b: number[] = [];

    const idx = (t: number, offset: number) => t * varsPerPeriod + offset;

    for (let t = 0; t < T; t++) {
      c[idx(t, 0)] = costs.regularCost;
      c[idx(t, 1)] = costs.overtimeCost;
      c[idx(t, 2)] = costs.subcontractCost;
      c[idx(t, 3)] = costs.holdingCost;
      const terminalPenalty =
        t === T - 1 ? Math.max(costs.subcontractCost * 1.5, costs.unitPrice - costs.materialCost) : 0;
      c[idx(t, 4)] = (allowBacklog ? costs.backlogCost : costs.backlogCost * 25) + terminalPenalty;
      c[idx(t, 5)] = costs.hireCost;
      c[idx(t, 6)] = costs.fireCost;
      // Slacks cost 0

      // 1) Inventory balance row (rowIndex = 5*t + 0):
      // P_t + O_t + S_t - I_t + B_t + (t>0 ? I_{t-1} - B_{t-1} : 0) = D_t - (t==0 ? I_0 : 0)
      const balRow = new Array(numVars).fill(0);
      balRow[idx(t, 0)] = 1;
      balRow[idx(t, 1)] = 1;
      balRow[idx(t, 2)] = 1;
      balRow[idx(t, 3)] = -1;
      balRow[idx(t, 4)] = 1;
      if (t > 0) {
        balRow[idx(t - 1, 3)] = 1;
        balRow[idx(t - 1, 4)] = -1;
      }
      A.push(balRow);
      b.push(t === 0 ? demand[t] - initialInventory : demand[t]);

      // 2) Smoothing row (rowIndex = 5*t + 1):
      // P_t - P_{t-1} - H_t + F_t = 0  (for t=0: P_0 - H_0 + F_0 = P_{-1})
      const smoothRow = new Array(numVars).fill(0);
      smoothRow[idx(t, 0)] = 1;
      smoothRow[idx(t, 5)] = -1;
      smoothRow[idx(t, 6)] = 1;
      if (t > 0) {
        smoothRow[idx(t - 1, 0)] = -1;
      }
      A.push(smoothRow);
      b.push(t === 0 ? Math.min(regCap, initialWorkforceOutput) : 0);

      // 3) Regular cap: P_t + s_reg = regCap
      const regRow = new Array(numVars).fill(0);
      regRow[idx(t, 0)] = 1;
      regRow[idx(t, 7)] = 1;
      A.push(regRow);
      b.push(regCap);

      // 4) Overtime cap: O_t + s_ot = otCap
      const otRow = new Array(numVars).fill(0);
      otRow[idx(t, 1)] = 1;
      otRow[idx(t, 8)] = 1;
      A.push(otRow);
      b.push(otCap);

      // 5) Subcontract cap: S_t + s_sub = subCap
      const subRow = new Array(numVars).fill(0);
      subRow[idx(t, 2)] = 1;
      subRow[idx(t, 9)] = 1;
      A.push(subRow);
      b.push(subCap);
    }

    const res = solveSimplex(c, A, b);
    if (res.feasible) {
      // Reconstruct I_t, B_t, H_t, F_t sequentially from rounded (P_t, O_t, S_t)
      // to guarantee exact integer inventory conservation without +/-1 rounding drift.
      let runInv = initialInventory;
      let runBack = 0;
      let runReg = Math.min(regCap, initialWorkforceOutput);
      let hasAnyBacklog = false;

      const decisions = Array.from({ length: T }, (_, t) => {
        const P = Math.min(regCap, Math.max(0, Math.round(res.x[idx(t, 0)])));
        const O = Math.min(otCap, Math.max(0, Math.round(res.x[idx(t, 1)])));
        const S = Math.min(subCap, Math.max(0, Math.round(res.x[idx(t, 2)])));
        const net = runInv - runBack + P + O + S - demand[t];
        const I = net >= 0 ? net : 0;
        const B = net < 0 ? -net : 0;
        if (B > 0) hasAnyBacklog = true;
        const H = Math.max(0, P - runReg);
        const F = Math.max(0, runReg - P);
        runInv = I;
        runBack = B;
        runReg = P;
        return {
          P,
          O,
          S,
          I,
          B,
          H,
          F,
          demandShadow: Math.round(Math.abs(res.duals[5 * t + 0])),
          capShadow: Math.round(Math.max(0, -res.duals[5 * t + 2])),
        };
      });

      const planFeasible = allowBacklog || !hasAnyBacklog;
      return buildSummaryFromDecisions(
        strategy,
        planFeasible,
        months,
        demand,
        safetyTargets,
        regCap,
        otCap,
        subCap,
        costs,
        decisions
      );
    }
  }

  // Rule-based heuristic evaluators: Chase, Level, Hybrid
  const totalDemand = demand.reduce((s, v) => s + v, 0);
  const avgNetTarget = Math.max(
    0,
    (totalDemand - initialInventory + safetyTargets[T - 1]) / T
  );

  let prevInv = initialInventory;
  let prevBacklog = 0;
  let prevReg = Math.min(regCap, initialWorkforceOutput);
  let hasHeuristicBacklog = false;

  const decisions = demand.map((d, t) => {
    const ss = safetyTargets[t];
    let targetOutput = d;

    if (strategy === 'chase') {
      // Produce exactly enough to meet demand + maintain safety stock
      targetOutput = Math.max(0, d + ss - prevInv + prevBacklog);
    } else if (strategy === 'level') {
      // Flat production at average net demand (capped by max capacity)
      targetOutput = avgNetTarget;
    } else {
      // Hybrid: smooth regular production + reactive overtime/subcontract during peaks
      const baseLevel = Math.min(regCap, Math.max(avgNetTarget * 0.92, d * 0.78));
      const neededWithSafety = Math.max(0, d + ss - prevInv + prevBacklog);
      targetOutput = neededWithSafety > regCap ? neededWithSafety : Math.max(baseLevel, neededWithSafety * 0.85);
    }

    const P = Math.min(regCap, Math.round(targetOutput));
    const rem1 = Math.max(0, Math.round(targetOutput) - P);
    const O = strategy === 'level' ? Math.min(otCap, Math.max(0, Math.round(targetOutput - P))) : Math.min(otCap, rem1);
    const rem2 = Math.max(0, rem1 - O);
    const S = Math.min(subCap, rem2);

    const netAvailable = prevInv - prevBacklog + P + O + S - d;
    const I = netAvailable >= 0 ? netAvailable : 0;
    const B = netAvailable < 0 ? -netAvailable : 0;
    if (B > 0) hasHeuristicBacklog = true;
    const H = Math.max(0, P - prevReg);
    const F = Math.max(0, prevReg - P);

    const capShadow = P >= regCap - 1 ? Math.max(0, costs.overtimeCost - costs.regularCost) : 0;

    prevInv = I;
    prevBacklog = B;
    prevReg = P;

    return {
      P,
      O,
      S,
      I,
      B,
      H,
      F,
      demandShadow: costs.regularCost + costs.holdingCost,
      capShadow,
    };
  });

  return buildSummaryFromDecisions(
    strategy,
    allowBacklog || !hasHeuristicBacklog,
    months,
    demand,
    safetyTargets,
    regCap,
    otCap,
    subCap,
    costs,
    decisions
  );
}

function buildSummaryFromDecisions(
  strategy: PlanningStrategy,
  feasible: boolean,
  months: string[],
  demand: number[],
  safetyTargets: number[],
  regCap: number,
  otCap: number,
  subCap: number,
  costs: CostParameters,
  decisions: Array<{
    P: number;
    O: number;
    S: number;
    I: number;
    B: number;
    H: number;
    F: number;
    demandShadow: number;
    capShadow: number;
  }>
): PlanSummary {
  let regTotalCost = 0;
  let otTotalCost = 0;
  let subTotalCost = 0;
  let holdTotalCost = 0;
  let backTotalCost = 0;
  let smoothTotalCost = 0;

  let totalRegular = 0;
  let totalOvertime = 0;
  let totalSubcontract = 0;
  let totalInv = 0;
  let totalDelayedUnits = 0;
  let totalDemand = 0;

  const cleanPeriods: PeriodPlanResult[] = decisions.map((dec, t) => {
    const totalProd = dec.P + dec.O + dec.S;
    const cReg = dec.P * costs.regularCost;
    const cOt = dec.O * costs.overtimeCost;
    const cSub = dec.S * costs.subcontractCost;
    const cHold = dec.I * costs.holdingCost;
    const cBack = dec.B * costs.backlogCost;
    const cSmooth = dec.H * costs.hireCost + dec.F * costs.fireCost;
    const periodCost = cReg + cOt + cSub + cHold + cBack + cSmooth;

    regTotalCost += cReg;
    otTotalCost += cOt;
    subTotalCost += cSub;
    holdTotalCost += cHold;
    backTotalCost += cBack;
    smoothTotalCost += cSmooth;

    totalRegular += dec.P;
    totalOvertime += dec.O;
    totalSubcontract += dec.S;
    totalInv += dec.I;
    const prevBack = t > 0 ? decisions[t - 1].B : 0;
    totalDelayedUnits += Math.max(0, dec.B - prevBack);
    totalDemand += demand[t];

    const totalAvailCap = Math.max(1, regCap + otCap + subCap);
    return {
      monthIndex: t,
      monthLabel: months[t] ?? `M${t + 1}`,
      demand: demand[t],
      regularProd: dec.P,
      overtimeProd: dec.O,
      subcontractProd: dec.S,
      totalProd,
      endingInventory: dec.I,
      backlog: dec.B,
      safetyStockTarget: safetyTargets[t],
      hiredUnits: dec.H,
      firedUnits: dec.F,
      regularUtilization: regCap > 0 ? dec.P / regCap : 0,
      totalUtilization: totalProd / totalAvailCap,
      periodCost,
      demandShadowPrice: dec.demandShadow,
      capacityShadowPrice: dec.capShadow,
    };
  });

  const endingBacklog = decisions.length > 0 ? decisions[decisions.length - 1].B : 0;
  const totalProduction = totalRegular + totalOvertime + totalSubcontract;
  const materialCostTotal = totalProduction * costs.materialCost;
  const totalOperating = regTotalCost + otTotalCost + subTotalCost + holdTotalCost + backTotalCost + smoothTotalCost;
  const totalAllIn = totalOperating + materialCostTotal;
  const deliveredUnits = Math.max(0, totalDemand - endingBacklog);
  const fillRate = totalDemand > 0 ? Math.max(0, Math.min(1, 1 - totalDelayedUnits / totalDemand)) : 1;
  const revenue = deliveredUnits * costs.unitPrice;
  const grossProfit = revenue - totalAllIn;
  const grossMargin = revenue > 0 ? grossProfit / revenue : 0;

  return {
    strategy,
    feasible,
    periods: cleanPeriods,
    totalDemand,
    totalRegular,
    totalOvertime,
    totalSubcontract,
    totalProduction,
    avgInventory: decisions.length > 0 ? totalInv / decisions.length : 0,
    totalBacklogUnits: endingBacklog,
    fillRate,
    avgUtilization:
      cleanPeriods.reduce((s, p) => s + p.regularUtilization, 0) / Math.max(1, cleanPeriods.length),
    costBreakdown: {
      regular: regTotalCost,
      overtime: otTotalCost,
      subcontract: subTotalCost,
      holding: holdTotalCost,
      backlog: backTotalCost,
      smoothing: smoothTotalCost,
      material: materialCostTotal,
      totalOperating,
      totalAllIn,
    },
    revenue,
    grossProfit,
    grossMargin,
  };
}

export function generatePythonSolverCode(
  framework: 'pulp' | 'scipy',
  caseData: IndustryCase,
  demand: number[],
  regCap: number,
  otCap: number,
  subCap: number,
  initialInv: number
): string {
  const demandStr = `[${demand.join(', ')}]`;
  const c = caseData.costs;
  const pPrev = Math.min(regCap, caseData.initialWorkforceOutput);

  if (framework === 'pulp') {
    return `import pulp
import matplotlib.pyplot as plt

# Standalone Aggregate Planning LP Model (pip install pulp matplotlib)
# Case: ${caseData.code}
T = ${demand.length}
periods = list(range(T))
labels = [f"M{t+1}" for t in periods]
D = ${demandStr}

I0 = ${initialInv}
P_prev = ${pPrev}
C_reg, C_ot, C_sub = ${regCap}, ${otCap}, ${subCap}

# Unit Cost Parameters
c_reg, c_ot, c_sub = ${c.regularCost}, ${c.overtimeCost}, ${c.subcontractCost}
c_inv, c_back = ${c.holdingCost}, ${c.backlogCost}
c_hire, c_fire = ${c.hireCost}, ${c.fireCost}
terminal_pen = max(c_sub * 1.5, ${c.unitPrice - c.materialCost})

model = pulp.LpProblem("Supply_Chain_Aggregate_Plan", pulp.LpMinimize)

P = pulp.LpVariable.dicts("Regular", periods, lowBound=0, upBound=C_reg)
O = pulp.LpVariable.dicts("Overtime", periods, lowBound=0, upBound=C_ot)
S = pulp.LpVariable.dicts("Subcontract", periods, lowBound=0, upBound=C_sub)
I = pulp.LpVariable.dicts("Inventory", periods, lowBound=0)
B = pulp.LpVariable.dicts("Backlog", periods, lowBound=0)
H = pulp.LpVariable.dicts("RampUp", periods, lowBound=0)
F = pulp.LpVariable.dicts("RampDown", periods, lowBound=0)

model += pulp.lpSum(
    c_reg * P[t] + c_ot * O[t] + c_sub * S[t]
    + c_inv * I[t] + (c_back + (terminal_pen if t == T - 1 else 0)) * B[t]
    + c_hire * H[t] + c_fire * F[t]
    for t in periods
)

for t in periods:
    inv_in = I0 if t == 0 else I[t - 1] - B[t - 1]
    model += inv_in + P[t] + O[t] + S[t] - I[t] + B[t] == D[t], f"Balance_{t}"
    prev_p = P_prev if t == 0 else P[t - 1]
    model += P[t] - prev_p == H[t] - F[t], f"Smoothing_{t}"

model.solve(pulp.PULP_CBC_CMD(msg=False))
print("Solver Status:", pulp.LpStatus[model.status])
print(f"Optimal Total Operating Cost: {pulp.value(model.objective):,.0f}")

p_vals = [P[t].varValue for t in periods]
o_vals = [O[t].varValue for t in periods]
s_vals = [S[t].varValue for t in periods]
i_vals = [I[t].varValue for t in periods]
b_vals = [B[t].varValue for t in periods]

for t in periods:
    print(f"{labels[t]:>3}: Regular={p_vals[t]:.0f}, Overtime={o_vals[t]:.0f}, Subcontract={s_vals[t]:.0f}, Inventory={i_vals[t]:.0f}, Backlog={b_vals[t]:.0f}")

# Visualization (All Titles, Legends, and Axis Labels in English)
fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 6.5), sharex=True)
ax1.bar(labels, p_vals, label="Regular Production", color="#0F766E")
ax1.bar(labels, o_vals, bottom=p_vals, label="Overtime Production", color="#0369A1")
po_sum = [p + o for p, o in zip(p_vals, o_vals)]
ax1.bar(labels, s_vals, bottom=po_sum, label="Subcontracting", color="#B45309")
ax1.plot(labels, D, color="#0F172A", marker="o", linewidth=2, label="Market Demand")
ax1.set_title("Aggregate Production & Demand Plan (Optimal LP)")
ax1.set_ylabel("Volume (Units)")
ax1.legend(loc="upper left", ncol=2)
ax1.grid(axis="y", linestyle="--", alpha=0.4)

ax2.plot(labels, i_vals, color="#0369A1", marker="s", linewidth=2, label="Ending Inventory")
ax2.plot(labels, b_vals, color="#BE123C", linestyle="--", marker="^", label="Backlog")
ax2.set_title("Ending Inventory & Backlog Trajectory")
ax2.set_xlabel("Planning Period (Month)")
ax2.set_ylabel("Stock / Backlog (Units)")
ax2.legend(loc="upper right")
ax2.grid(axis="y", linestyle="--", alpha=0.4)

plt.tight_layout()
plt.show()
`;
  }

  return `import numpy as np
from scipy.optimize import linprog
import matplotlib.pyplot as plt

# Standalone Aggregate Planning Vectorized LP (pip install numpy scipy matplotlib)
# Case: ${caseData.code}
D = np.array(${demandStr}, dtype=float)
T = len(D)
labels = [f"M{t+1}" for t in range(T)]
I0 = ${initialInv}
C_reg, C_ot, C_sub = ${regCap}, ${otCap}, ${subCap}

c_reg, c_ot, c_sub = ${c.regularCost}, ${c.overtimeCost}, ${c.subcontractCost}
c_inv, c_back = ${c.holdingCost}, ${c.backlogCost}
terminal_pen = max(c_sub * 1.5, ${c.unitPrice - c.materialCost})

# Decision variables per period: [P_t, O_t, S_t, I_t, B_t]
c = np.tile([c_reg, c_ot, c_sub, c_inv, c_back], T)
c[5 * (T - 1) + 4] += terminal_pen

A_eq = np.zeros((T, 5 * T))
b_eq = D.copy()
b_eq[0] -= I0

for t in range(T):
    A_eq[t, 5*t + 0] = 1.0   # P_t
    A_eq[t, 5*t + 1] = 1.0   # O_t
    A_eq[t, 5*t + 2] = 1.0   # S_t
    A_eq[t, 5*t + 3] = -1.0  # -I_t
    A_eq[t, 5*t + 4] = 1.0   # +B_t
    if t > 0:
        A_eq[t, 5*(t-1) + 3] = 1.0   # +I_{t-1}
        A_eq[t, 5*(t-1) + 4] = -1.0  # -B_{t-1}

bounds = [(0, C_reg), (0, C_ot), (0, C_sub), (0, None), (0, None)] * T
res = linprog(c, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")

print("Solver Success:", res.success, "| Optimal Cost:", f"{res.fun:,.0f}")
sol = res.x.reshape(T, 5)
for t, row in enumerate(sol):
    print(f"{labels[t]:>3}: Regular={row[0]:.0f}, Overtime={row[1]:.0f}, Subcontract={row[2]:.0f}, Inventory={row[3]:.0f}, Backlog={row[4]:.0f}")

# Visualization (All Titles, Legends, and Axis Labels in English)
fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 6.5), sharex=True)
ax1.bar(labels, sol[:, 0], label="Regular Production", color="#0F766E")
ax1.bar(labels, sol[:, 1], bottom=sol[:, 0], label="Overtime Production", color="#0369A1")
ax1.bar(labels, sol[:, 2], bottom=sol[:, 0] + sol[:, 1], label="Subcontracting", color="#B45309")
ax1.plot(labels, D, color="#0F172A", marker="o", linewidth=2, label="Market Demand")
ax1.set_title("Aggregate Production & Demand Plan (SciPy HiGHS)")
ax1.set_ylabel("Volume (Units)")
ax1.legend(loc="upper left", ncol=2)
ax1.grid(axis="y", linestyle="--", alpha=0.4)

ax2.plot(labels, sol[:, 3], color="#0369A1", marker="s", linewidth=2, label="Ending Inventory")
ax2.plot(labels, sol[:, 4], color="#BE123C", linestyle="--", marker="^", label="Backlog")
ax2.set_title("Ending Inventory & Backlog Trajectory")
ax2.set_xlabel("Planning Period (Month)")
ax2.set_ylabel("Stock / Backlog (Units)")
ax2.legend(loc="upper right")
ax2.grid(axis="y", linestyle="--", alpha=0.4)

plt.tight_layout()
plt.show()
`;
}
