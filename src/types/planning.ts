export type ModuleId =
  | '01-model'
  | '02-cases'
  | '03-demand'
  | '04-supply'
  | '05-production'
  | '06-inventory'
  | '07-sop'
  | '08-rolling'
  | '09-scenarios'
  | '10-python-ai'
  | '11-report';

export type PlanningStrategy = 'lp_optimal' | 'chase' | 'level' | 'hybrid';

export type CaseCategory =
  | 'all'
  | 'seasonal'
  | 'capacity_constrained'
  | 'long_lead_time'
  | 'perishable_fast';

export interface ProductFamily {
  id: string;
  name: string;
  share: number; // 0-1
  unitPrice: number;
  unitMargin: number;
  growthRate: number;
  demandVolatility: number; // CV
}

export interface SupplierProfile {
  id: string;
  materialGroup: string;
  supplierName: string;
  tier: '核心战略' | '主力合格' | '备用弹性';
  leadTimeWeeks: number;
  moq: number;
  unitCost: number;
  maxCapacityPerMonth: number;
  onTimeRate: number; // 0-1
  riskScore: number; // 1-100, higher is riskier
  defaultShare: number; // 0-1
}

export interface ProductionLine {
  id: string;
  name: string;
  monthlyRegularCap: number;
  monthlyOvertimeCap: number;
  changeoverHours: number;
  efficiency: number; // 0-1
}

export interface CostParameters {
  unitPrice: number;
  materialCost: number;
  regularCost: number;
  overtimeCost: number;
  subcontractCost: number;
  holdingCost: number;
  backlogCost: number;
  hireCost: number;
  fireCost: number;
  orderingCost: number;
}

export interface IndustryCase {
  id: string;
  code: string;
  name: string;
  industry: string;
  category: Exclude<CaseCategory, 'all'>;
  summary: string;
  keyChallenge: string;
  unitLabel: string;
  horizonMonths: number;
  months: string[];
  baseDemand: number[]; // 12 months
  initialInventory: number;
  initialWorkforceOutput: number;
  safetyStockDays: number;
  regularCapPerMonth: number;
  overtimeCapPerMonth: number;
  subcontractCapPerMonth: number;
  costs: CostParameters;
  productFamilies: ProductFamily[];
  suppliers: SupplierProfile[];
  lines: ProductionLine[];
  complexityScores: {
    demandVolatility: number; // 0-100
    capacityRigidity: number;
    supplyRisk: number;
    holdingSensitivity: number;
    stockoutPenalty: number;
    bomComplexity: number;
  };
}

export interface PeriodPlanResult {
  monthIndex: number;
  monthLabel: string;
  demand: number;
  regularProd: number;
  overtimeProd: number;
  subcontractProd: number;
  totalProd: number;
  endingInventory: number;
  backlog: number;
  safetyStockTarget: number;
  hiredUnits: number;
  firedUnits: number;
  regularUtilization: number;
  totalUtilization: number;
  periodCost: number;
  demandShadowPrice: number;
  capacityShadowPrice: number;
}

export interface PlanSummary {
  strategy: PlanningStrategy;
  feasible: boolean;
  periods: PeriodPlanResult[];
  totalDemand: number;
  totalRegular: number;
  totalOvertime: number;
  totalSubcontract: number;
  totalProduction: number;
  avgInventory: number;
  totalBacklogUnits: number;
  fillRate: number; // 0-1
  avgUtilization: number;
  costBreakdown: {
    regular: number;
    overtime: number;
    subcontract: number;
    holding: number;
    backlog: number;
    smoothing: number;
    material: number;
    totalOperating: number;
    totalAllIn: number;
  };
  revenue: number;
  grossProfit: number;
  grossMargin: number;
}

export interface AiDiagnosisResponse {
  executiveSummary: string;
  healthAssessment: string;
  bottleneckFindings: Array<{
    area: string;
    severity: '高' | '中' | '低';
    detail: string;
    impact: string;
  }>;
  optimizationOpportunities: Array<{
    title: string;
    action: string;
    estimatedBenefit: string;
  }>;
  sopRecommendations: string[];
}
