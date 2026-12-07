import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Plus, Bot } from 'lucide-react';
import type {
  Category,
  DashboardSummary,
  InventoryMovement,
  NavSection,
  Product,
  Store,
  User,
} from './types/inventory.ts';
import { apiRequest } from './utils/api.ts';
import { AuthView } from './components/AuthView.tsx';
import { StoreSetupWizard } from './components/StoreSetupWizard.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ProductsCatalogView } from './components/ProductsCatalogView.tsx';
import { ProductFormView } from './components/ProductFormView.tsx';
import { CategoriesView } from './components/CategoriesView.tsx';
import { MovementsView } from './components/MovementsView.tsx';
import { AlertsView } from './components/AlertsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { AiAssistantView } from './components/AiAssistantView.tsx';
import { StoreSettingsView } from './components/StoreSettingsView.tsx';
import { AccountSettingsView } from './components/AccountSettingsView.tsx';
import { getProductStockStatus, isExpiringSoon } from './utils/format.ts';

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  products: 'Mis productos',
  'create-product': 'Crear producto',
  categories: 'Categorías',
  movements: 'Entradas y salidas',
  alerts: 'Alertas de inventario',
  reports: 'Reportes',
  ai: 'InventaPro AI',
  'store-settings': 'Datos de mi tienda',
  account: 'Mi cuenta',
};

export default function App() {
  const [bootstrapping, setBootstrapping] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  useEffect(() => {
    apiRequest<{ user: User | null; store: Store | null }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setStore(res.store);
      })
      .catch(() => {
        setUser(null);
        setStore(null);
      })
      .finally(() => setBootstrapping(false));
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const [dashRes, prodRes, catRes, movRes] = await Promise.all([
        apiRequest<{ summary: DashboardSummary }>('/api/dashboard'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ movements: InventoryMovement[] }>('/api/movements'),
      ]);
      setSummary(dashRes.summary);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
      setMovements(movRes.movements);
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (user && store) {
      refreshWorkspace();
    }
  }, [user?.id, store?.id, refreshWorkspace]);

  const handleAuthenticated = (authedUser: User, authedStore: Store | null) => {
    setUser(authedUser);
    setStore(authedStore);
    setActiveSection('dashboard');
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    setStore(null);
    setSummary(null);
    setProducts([]);
    setCategories([]);
    setMovements([]);
    setActiveSection('dashboard');
  };

  const alertCount = useMemo(() => {
    return products.filter(
      (p) => getProductStockStatus(p) !== 'available' || isExpiringSoon(p),
    ).length;
  }, [products]);

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Cargando InventaPro...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  if (!store) {
    return (
      <StoreSetupWizard
        user={user}
        onStoreCreated={(created) => {
          setStore(created);
          setActiveSection('dashboard');
        }}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        onLogout={handleLogout}
        store={store}
        user={user}
        alertCount={alertCount}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline truncate max-w-[180px]">{store.name}</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeSection !== 'ai' && (
              <button
                type="button"
                onClick={() => setActiveSection('ai')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">InventaPro AI</span>
              </button>
            )}
            {activeSection !== 'create-product' && (
              <button
                type="button"
                onClick={() => setActiveSection('create-product')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear producto</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              store={store}
              summary={summary}
              loading={loadingWorkspace}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'products' && (
            <ProductsCatalogView
              store={store}
              products={products}
              categories={categories}
              onCreateNew={() => setActiveSection('create-product')}
              onCategoryCreated={() => refreshWorkspace()}
              onProductUpdated={() => refreshWorkspace()}
              onProductDeleted={() => refreshWorkspace()}
              onMovementRecorded={() => refreshWorkspace()}
            />
          )}

          {activeSection === 'create-product' && (
            <ProductFormView
              store={store}
              categories={categories}
              onCategoryCreated={() => refreshWorkspace()}
              onSaved={() => {
                refreshWorkspace();
                setActiveSection('products');
              }}
              onCancel={() => setActiveSection('products')}
            />
          )}

          {activeSection === 'categories' && (
            <CategoriesView
              store={store}
              categories={categories}
              onRefresh={() => refreshWorkspace()}
            />
          )}

          {activeSection === 'movements' && (
            <MovementsView
              store={store}
              products={products}
              movements={movements}
              onMovementSaved={() => refreshWorkspace()}
            />
          )}

          {activeSection === 'alerts' && (
            <AlertsView
              store={store}
              products={products}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'reports' && <ReportsView store={store} />}

          {activeSection === 'ai' && (
            <AiAssistantView
              store={store}
              user={user}
              onInventoryMutated={() => refreshWorkspace()}
            />
          )}

          {activeSection === 'store-settings' && (
            <StoreSettingsView
              store={store}
              onStoreUpdated={(updated) => setStore(updated)}
            />
          )}

          {activeSection === 'account' && (
            <AccountSettingsView
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
