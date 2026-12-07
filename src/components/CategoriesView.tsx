import { useState } from 'react';
import { Tags, Plus, Pencil, Trash2, AlertCircle, Check, X } from 'lucide-react';
import { CATEGORY_COLORS, type Category, type Store } from '../types/inventory.ts';
import { apiRequest, ApiError } from '../utils/api.ts';
import { formatNumber } from '../utils/format.ts';

interface CategoriesViewProps {
  store: Store;
  categories: Category[];
  onRefresh: () => void;
}

export function CategoriesView({ store, categories, onRefresh }: CategoriesViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(CATEGORY_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState<Category | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState(CATEGORY_COLORS[0]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('El nombre de la categoría debe tener al menos 2 caracteres.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/categories', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim(), color },
      });
      setName('');
      setDescription('');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cat: Category) => {
    setEditing(cat);
    setEditName(cat.name);
    setEditDesc(cat.description);
    setEditColor(cat.color);
    setError('');
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    if (editName.trim().length < 2) {
      setError('El nombre de la categoría es obligatorio.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/categories/${editing.id}`, {
        method: 'PUT',
        body: { name: editName.trim(), description: editDesc.trim(), color: editColor },
      });
      setEditing(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    setError('');
    try {
      await apiRequest(`/api/categories/${cat.id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar la categoría.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Categorías</h1>
        <p className="text-sm text-slate-500">
          Crea y administra las categorías exclusivas de {store.name} para organizar tus productos.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Create Category Form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Plus className="w-4 h-4 text-blue-600" />
            <span>Crear categoría</span>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nombre *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Bebidas, Ferretería, Ropa..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Descripción (opcional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Qué tipo de productos agrupa..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Color identificador</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    color === c ? 'border-slate-900 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {saving ? 'Guardando...' : 'Guardar categoría'}
          </button>
        </form>

        {/* Categories List */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Categorías registradas ({categories.length})
            </h2>
          </div>

          {categories.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                <Tags className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-slate-900">Aún no has creado categorías</p>
              <p className="text-xs text-slate-500">
                Crea categorías personalizadas a la izquierda para clasificar tu inventario.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {categories.map((cat) => {
                const isEditing = editing?.id === cat.id;
                return (
                  <div key={cat.id} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {isEditing ? (
                      <div className="flex-1 grid sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder="Descripción"
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <div className="sm:col-span-2 flex items-center justify-between gap-3">
                          <div className="flex gap-1.5">
                            {CATEGORY_COLORS.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setEditColor(c)}
                                className={`w-6 h-6 rounded-full border-2 ${
                                  editColor === c ? 'border-slate-900' : 'border-transparent'
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveEdit}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Guardar
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-sm mt-1 shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{cat.name}</p>
                            {cat.description && (
                              <p className="text-xs text-slate-500 mt-0.5">{cat.description}</p>
                            )}
                            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                              {formatNumber(cat.productCount ?? 0)} productos · {formatNumber(cat.totalUnits ?? 0)} unidades
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(cat)}
                            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            title="Editar categoría"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat)}
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                            title="Eliminar categoría"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
