import { useState } from 'react';
import { Building2, Upload, ArrowRight, CheckCircle2, AlertCircle, LogOut } from 'lucide-react';
import {
  BUSINESS_TYPES,
  CURRENCIES,
  type BusinessType,
  type CurrencyCode,
  type Store,
  type User,
} from '../types/inventory.ts';
import { apiRequest, ApiError, uploadImageFile } from '../utils/api.ts';
import { InventaProLogo, StoreLogoBadge } from './BrandLogo.tsx';

interface StoreSetupWizardProps {
  user: User;
  onStoreCreated: (store: Store) => void;
  onLogout: () => void;
}

export function StoreSetupWizard({ user, onStoreCreated, onLogout }: StoreSetupWizardProps) {
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState(user.fullName);
  const [businessType, setBusinessType] = useState<BusinessType>('Tienda de barrio');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState(user.email);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('COP');
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingLogo(true);
    try {
      const url = await uploadImageFile(file);
      setLogoUrl(url);
    } catch (err: any) {
      setError(err?.message || 'No se pudo subir el logotipo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (name.trim().length < 2) {
      setError('El nombre de la tienda o empresa es obligatorio.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setError('El nombre del propietario es obligatorio.');
      return;
    }

    setSaving(true);
    try {
      const data = await apiRequest<{ store: Store }>('/api/store', {
        method: 'POST',
        body: {
          name: name.trim(),
          ownerName: ownerName.trim(),
          businessType,
          description: description.trim(),
          contactEmail: contactEmail.trim(),
          phone: phone.trim(),
          address: address.trim(),
          logoUrl,
          currency,
        },
      });
      onStoreCreated(data.store);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar tu tienda.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        <InventaProLogo size="md" />
        <div className="flex items-center gap-4 text-sm text-slate-600">
          <span className="hidden sm:inline truncate max-w-[220px]">{user.email}</span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </header>

      {/* Main Wizard Container */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10">
        <div className="mb-8 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
            <Building2 className="w-4 h-4" />
            <span>Configuración inicial del espacio de trabajo</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Configura tu tienda o negocio
          </h1>
          <p className="text-sm text-slate-600">
            Personaliza los datos de tu empresa para crear tu espacio de inventario independiente. Podrás editar esta información en cualquier momento.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 shadow-xs"
        >
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Logo upload */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-6 border-b border-slate-100">
            <StoreLogoBadge logoUrl={logoUrl} storeName={name || 'Tu tienda'} size="lg" />
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-900">Logotipo o imagen de la tienda</p>
              <p className="text-xs text-slate-500">PNG, JPG o WEBP. Máximo 3 MB (opcional).</p>
              <div className="flex items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingLogo ? 'Subiendo...' : 'Subir logotipo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoChange}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    Quitar imagen
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Fields Grid */}
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Nombre de la tienda o empresa *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Mercado Central El Roble"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Nombre del propietario *
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Nombre completo del titular"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Tipo de negocio *
              </label>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {BUSINESS_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Moneda de trabajo *
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Correo electrónico de contacto
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="contacto@tutienda.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Número de teléfono
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+57 300 000 0000"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Dirección (opcional)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Calle, número, ciudad o sede"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Descripción del negocio
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe brevemente los productos o servicios que gestionas..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Tu inventario iniciará limpio para que crees tus productos desde cero.</span>
            </div>

            <button
              type="submit"
              disabled={saving || uploadingLogo}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>{saving ? 'Creando tienda...' : 'Crear mi tienda'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
