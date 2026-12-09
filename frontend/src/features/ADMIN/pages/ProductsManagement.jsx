import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FaBoxOpen,
  FaCheck,
  FaEdit,
  FaPlus,
  FaSearch,
  FaTimes,
  FaToggleOff,
  FaToggleOn,
} from "react-icons/fa";
import { productsApi } from "../productsApi.js";

function unwrapProducts(res) {
  const payload = res?.data?.data ?? res?.data ?? res ?? [];
  return Array.isArray(payload) ? payload : [];
}

function getErrorMessage(error, fallback = "Something went wrong.") {
  const msg =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message;
  return Array.isArray(msg) ? msg.join(", ") : msg || fallback;
}

function ProductModal({
  open,
  product,
  onClose,
  onSubmit,
  submitting,
  submitError,
}) {
  const isEdit = Boolean(product);
  const [form, setForm] = useState({ name: "", code: "", description: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    if (product) {
      setForm({
        name: product.name || "",
        code: product.code || "",
        description: product.description || "",
      });
    } else {
      setForm({ name: "", code: "", description: "" });
    }
    setError("");
  }, [open, product]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const code = form.code.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "_");
    if (!name || !code) {
      setError("Product name and code are required.");
      return;
    }
    try {
      await onSubmit({
        name,
        code,
        description: form.description.trim() || undefined,
      });
    } catch {
      // handled by parent
    }
  };

  const inputClasses =
    "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100";

  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 sm:px-6 sm:py-5">
          <div>
            <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
              {isEdit ? "Edit Product" : "Add Product"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              Define loan products (e.g. LAP, UBL) that can be assigned to RMs and selected during lead onboarding.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Product Name *</span>
            <input
              value={form.name}
              onChange={(e) => {
                setForm((p) => ({ ...p, name: e.target.value }));
                setError("");
              }}
              placeholder="e.g. Loan Against Property"
              className={inputClasses}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Product Code *</span>
            <input
              value={form.code}
              onChange={(e) => {
                setForm((p) => ({
                  ...p,
                  code: e.target.value.toUpperCase(),
                }));
                setError("");
              }}
              placeholder="e.g. LAP, UBL"
              className={inputClasses}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Description (Optional)</span>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) =>
                setForm((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="Short summary of eligibility or product scope"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100"
            />
          </label>

          {(error || submitError) && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {error || submitError}
            </p>
          )}

          <div className="flex flex-col-reverse justify-end gap-2.5 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <FaCheck />
              {submitting
                ? isEdit
                  ? "Updating..."
                  : "Saving..."
                : isEdit
                  ? "Update Product"
                  : "Add Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductsManagement() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [togglingId, setTogglingId] = useState(null);

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await productsApi.getProducts({
        includeInactive: includeInactive ? "true" : "false",
      });
      setProducts(unwrapProducts(res));
    } catch (err) {
      setProducts([]);
      setError(getErrorMessage(err, "Unable to load products."));
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      [p.name, p.code, p.description].some((v) =>
        String(v || "").toLowerCase().includes(q),
      ),
    );
  }, [products, search]);

  const handleSaveProduct = async (payload) => {
    try {
      setSubmitting(true);
      setSubmitError("");
      setBanner("");
      if (editingProduct) {
        await productsApi.updateProduct(editingProduct.id, payload);
        setBanner(`Product "${payload.name}" updated.`);
      } else {
        await productsApi.createProduct(payload);
        setBanner(`Product "${payload.name}" created.`);
      }
      setModalOpen(false);
      setEditingProduct(null);
      await loadProducts();
    } catch (err) {
      setSubmitError(getErrorMessage(err, "Failed to save product."));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (item) => {
    try {
      setTogglingId(item.id);
      setBanner("");
      await productsApi.toggleProductStatus(item.id, !item.isActive);
      setBanner(
        `Product "${item.name}" ${!item.isActive ? "activated" : "deactivated"}.`,
      );
      await loadProducts();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update product status."));
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-r from-[#2575fc] via-[#1a4cb0] to-[#6a11cb] px-5 py-7 text-white shadow-xl shadow-blue-900/10 sm:rounded-[28px] sm:px-8 sm:py-9">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/25 bg-white/15 text-2xl">
              <FaBoxOpen />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                Products Master
              </h1>
              <p className="mt-1.5 text-xs text-white/85 sm:text-sm">
                Create and manage loan products (LAP, UBL, etc.) to assign per RM / user during onboarding.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setSubmitError("");
              setModalOpen(true);
            }}
            className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/20 px-5 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-white/30 sm:h-12 sm:rounded-2xl"
          >
            <FaPlus />
            Add Product
          </button>
        </div>
      </section>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {banner}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}

      <section className="rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-800 sm:text-lg">
              Configured Products
            </h2>
            <p className="text-xs text-slate-500">
              {filteredProducts.length} product(s)
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <label className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 sm:w-64">
              <FaSearch className="shrink-0 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or code..."
                className="w-full border-0 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              />
            </label>

            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
              Show Inactive
            </label>
          </div>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="mt-4 space-y-3 md:hidden">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Loading products...
            </div>
          ) : filteredProducts.length ? (
            filteredProducts.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-extrabold text-indigo-700">
                        {item.code}
                      </span>
                      <p className="truncate text-sm font-bold text-slate-800">
                        {item.name}
                      </p>
                    </div>
                    {item.description && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        {item.description}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      item.isActive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProduct(item);
                      setSubmitError("");
                      setModalOpen(true);
                    }}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700"
                  >
                    <FaEdit />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === item.id}
                    onClick={() => handleToggleStatus(item)}
                    className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold disabled:opacity-60 ${
                      item.isActive
                        ? "border-amber-200 bg-amber-50 text-amber-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {item.isActive ? <FaToggleOff /> : <FaToggleOn />}
                    {togglingId === item.id
                      ? "Updating..."
                      : item.isActive
                        ? "Deactivate"
                        : "Activate"}
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No products found.
            </div>
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="mt-5 hidden overflow-x-auto rounded-2xl border border-slate-200 md:block">
          <table className="w-full border-separate border-spacing-0 text-left">
            <thead>
              <tr className="bg-slate-50 text-xs font-black uppercase tracking-wider text-slate-600">
                <th className="border-b border-slate-200 px-5 py-4">Code</th>
                <th className="border-b border-slate-200 px-5 py-4">Product Name</th>
                <th className="border-b border-slate-200 px-5 py-4">Description</th>
                <th className="border-b border-slate-200 px-5 py-4">Status</th>
                <th className="border-b border-slate-200 px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    Loading products...
                  </td>
                </tr>
              ) : filteredProducts.length ? (
                filteredProducts.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-extrabold text-indigo-700">
                        {item.code}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-800">
                      {item.name}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {item.description || "—"}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${
                          item.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {item.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(item);
                            setSubmitError("");
                            setModalOpen(true);
                          }}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                          title="Edit product"
                        >
                          <FaEdit />
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === item.id}
                          onClick={() => handleToggleStatus(item)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-60 ${
                            item.isActive
                              ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {item.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ProductModal
        open={modalOpen}
        product={editingProduct}
        onClose={() => {
          if (!submitting) {
            setModalOpen(false);
            setEditingProduct(null);
            setSubmitError("");
          }
        }}
        onSubmit={handleSaveProduct}
        submitting={submitting}
        submitError={submitError}
      />
    </div>
  );
}
