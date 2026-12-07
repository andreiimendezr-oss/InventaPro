import {
  LayoutDashboard,
  Package,
  PlusCircle,
  Tags,
  ArrowLeftRight,
  AlertTriangle,
  BarChart3,
  Bot,
  Store as StoreIcon,
  UserCog,
  LogOut,
  X,
} from 'lucide-react';
import type { NavSection, Store, User } from '../types/inventory.ts';
import { InventaProLogo, StoreLogoBadge } from './BrandLogo.tsx';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  onLogout: () => void;
  store: Store;
  user: User;
  alertCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Mis productos', icon: Package },
  { id: 'create-product', label: 'Crear producto', icon: PlusCircle },
  { id: 'categories', label: 'Categorías', icon: Tags },
  { id: 'movements', label: 'Entradas y salidas', icon: ArrowLeftRight },
  { id: 'alerts', label: 'Alertas de inventario', icon: AlertTriangle },
  { id: 'reports', label: 'Reportes', icon: BarChart3 },
  { id: 'ai', label: 'InventaPro AI', icon: Bot },
  { id: 'store-settings', label: 'Datos de mi tienda', icon: StoreIcon },
  { id: 'account', label: 'Mi cuenta', icon: UserCog },
];

export function Sidebar({
  activeSection,
  onSelect,
  onLogout,
  store,
  user,
  alertCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const content = (
    <aside className="w-[264px] h-full bg-[#0B1437] text-slate-200 flex flex-col border-r border-slate-800/80 select-none">
      {/* Brand Header */}
      <div className="px-5 py-5 flex items-center justify-between border-b border-white/10">
        <InventaProLogo dark size="md" />
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Store Identity Card */}
      <div className="px-4 py-3.5 border-b border-white/10 flex items-center gap-3">
        <StoreLogoBadge logoUrl={store.logoUrl} storeName={store.name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white truncate">{store.name}</p>
          <p className="text-xs text-slate-400 truncate">
            {store.businessType} · {store.currency}
          </p>
        </div>
      </div>

      {/* Navigation Links (10 main + 1 logout = 11) */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const isAi = item.id === 'ai';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? isAi
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-white/8'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : isAi ? 'text-violet-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'alerts' && alertCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                    isActive ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {alertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* User & Logout */}
      <div className="p-3 border-t border-white/10 space-y-2">
        <div className="px-3 py-1.5">
          <p className="text-xs font-medium text-white truncate">{user.fullName}</p>
          <p className="text-xs text-slate-400 truncate">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-red-300 hover:bg-red-500/10 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-screen sticky top-0 shrink-0">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
