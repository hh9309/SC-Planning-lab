import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Boxes,
  Compass,
  Cpu,
  Factory,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Menu,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { INDUSTRY_CASES } from '../data/cases';
import { usePlanning } from '../context/PlanningContext';
import { ModuleId } from '../types/planning';

interface NavGroup {
  tierLabel: string;
  items: Array<{
    id: ModuleId;
    num: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    tierLabel: '一、理论与案例',
    items: [
      { id: '01-model', num: '01', label: '供应链综合计划代数模型', icon: Compass },
      { id: '02-cases', num: '02', label: '六大实战案例库', icon: Layers },
    ],
  },
  {
    tierLabel: '二、需求与供应',
    items: [
      { id: '03-demand', num: '03', label: '市场需求与销售计划', icon: TrendingUp },
      { id: '04-supply', num: '04', label: '供应计划与采购协同', icon: Truck },
    ],
  },
  {
    tierLabel: '三、生产与库存',
    items: [
      { id: '05-production', num: '05', label: '生产计划与产能平衡', icon: Factory },
      { id: '06-inventory', num: '06', label: '库存目标与补货计划', icon: Boxes },
    ],
  },
  {
    tierLabel: '四、协同与优化',
    items: [
      { id: '07-sop', num: '07', label: '销售与运营计划（S&OP）', icon: GitBranch },
      { id: '08-rolling', num: '08', label: '滚动计划与动态调整', icon: RefreshCw },
      { id: '09-scenarios', num: '09', label: '多情景计划仿真与优化', icon: BarChart3 },
    ],
  },
  {
    tierLabel: '五、计算与决策',
    items: [
      { id: '10-python-ai', num: '10', label: 'Python计划求解与AI智能诊断', icon: Cpu },
      { id: '11-report', num: '11', label: '知识导引与报告导出', icon: BookOpen },
    ],
  },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeModule,
    setActiveModule,
    activeCaseId,
    selectCase,
    horizonMonths,
    setHorizonMonths,
    completedModules,
  } = usePlanning();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeMeta = (() => {
    for (const grp of NAV_GROUPS) {
      const found = grp.items.find((i) => i.id === activeModule);
      if (found) return { tier: grp.tierLabel, item: found };
    }
    return { tier: NAV_GROUPS[0].tierLabel, item: NAV_GROUPS[0].items[0] };
  })();

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      <div className="px-5 py-5 border-b border-[#E2E8F0]">
        <div className="text-[15px] font-bold text-[#0F172A] tracking-tight">
          Supply Chain Planning Studio
        </div>
        <div className="mt-0.5 text-xs text-[#64748B]">
          供应链综合计划实验与决策平台
        </div>
      </div>

      <nav aria-label="实验室模块导航" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.tierLabel}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#64748B] tracking-wide">
              {group.tierLabel}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                const visited = completedModules.includes(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#0F766E]/10 text-[#0F766E] font-semibold'
                          : 'text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0F766E]' : 'text-[#64748B]'}`} />
                      <span className="font-mono tabular-nums text-[11px] text-[#64748B] shrink-0">
                        {item.num}
                      </span>
                      <span className="truncate flex-1">{item.label}</span>
                      {visited && !isActive && (
                        <span className="text-[10px] text-[#94A3B8] shrink-0">已阅</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="px-4 py-3.5 border-t border-[#E2E8F0] bg-[#FAFBFD] text-xs text-[#64748B]">
        <div className="flex items-center justify-between">
          <span>实验进度</span>
          <span className="font-mono tabular-nums text-[#0F172A] font-medium">
            {completedModules.length} / 11 模块
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full bg-[#E2E8F0] rounded-sm overflow-hidden">
          <div
            className="h-full bg-[#0F766E] transition-all duration-300"
            style={{ width: `${Math.round((completedModules.length / 11) * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#0F172A]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-[276px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-[280px] max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="关闭导航"
              className="absolute top-4 right-3 p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Clean 3-zone header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0] px-4 lg:px-8 h-14 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开模块菜单"
              className="lg:hidden p-2 -ml-2 rounded-md text-[#475569] hover:bg-[#F1F5F9]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#64748B] truncate">
              <span className="hidden sm:inline whitespace-nowrap">{activeMeta.tier}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-[#0F172A] font-medium truncate">
                {activeMeta.item.num} {activeMeta.item.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#64748B]" />
              <select
                aria-label="全局切换实战案例"
                value={activeCaseId}
                onChange={(e) => selectCase(e.target.value)}
                className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 text-[#0F172A] font-medium focus:outline-none focus:border-[#0F766E] max-w-[210px] truncate cursor-pointer"
              >
                {INDUSTRY_CASES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden sm:flex items-center rounded-lg bg-[#EFF2F6] p-0.5 border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setHorizonMonths(6)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  horizonMonths === 6 ? 'bg-white text-[#0F172A] font-medium shadow-xs' : 'text-[#64748B]'
                }`}
              >
                6个月
              </button>
              <button
                type="button"
                onClick={() => setHorizonMonths(12)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  horizonMonths === 12 ? 'bg-white text-[#0F172A] font-medium shadow-xs' : 'text-[#64748B]'
                }`}
              >
                12个月
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveModule('11-report')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>导出报告</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 py-6 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
