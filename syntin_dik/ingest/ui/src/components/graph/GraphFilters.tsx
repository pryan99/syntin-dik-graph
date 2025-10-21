import { colorForRecipe } from "@graph/colors";
import { formatRecipeLabel } from "@utils/format";

type GraphFiltersProps = {
  availableRecipes: string[];
  activeRecipes: string[];
  availableTenants: string[];
  activeTenants: string[];
  onRecipesChange: (recipes: string[]) => void;
  onTenantsChange: (tenants: string[]) => void;
  tenantColors: Record<string, string>;
};

export const GraphFilters = ({
  availableRecipes,
  activeRecipes,
  availableTenants,
  activeTenants,
  onRecipesChange,
  onTenantsChange,
  tenantColors,
}: GraphFiltersProps) => {
  const toggleRecipe = (recipe: string, checked: boolean) => {
    const next = new Set(activeRecipes);
    if (checked) {
      next.add(recipe);
    } else {
      next.delete(recipe);
    }
    onRecipesChange(Array.from(next));
  };

  const toggleTenant = (tenant: string, checked: boolean) => {
    const next = new Set(activeTenants);
    if (checked) {
      next.add(tenant);
    } else {
      next.delete(tenant);
    }
    onTenantsChange(Array.from(next));
  };

  return (
    <>
      <details className="overlay-section" open>
        <summary>Recipes</summary>
        {availableRecipes.length === 0 ? (
          <div className="placeholder">
            <p>No recipe edges yet.</p>
          </div>
        ) : (
          <div className="filter-group">
            {availableRecipes.map((recipe) => (
              <label key={recipe} className="filter-option">
                <input
                  type="checkbox"
                  checked={activeRecipes.includes(recipe)}
                  onChange={(event) => toggleRecipe(recipe, event.target.checked)}
                />
                <span className="chip-swatch" style={{ background: colorForRecipe(recipe) }} />
                {formatRecipeLabel(recipe)}
              </label>
            ))}
            <div className="filter-actions">
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onRecipesChange(availableRecipes)}
              >
                Select All
              </button>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => onRecipesChange([])}>
                Clear
              </button>
            </div>
          </div>
        )}
      </details>
      <details className="overlay-section" open>
        <summary>Tenants</summary>
        {availableTenants.length === 0 ? (
          <div className="placeholder">
            <p>No tenant data yet.</p>
          </div>
        ) : (
          <div className="filter-group">
            {availableTenants.map((tenant) => (
              <label key={tenant} className="filter-option">
                <input
                  type="checkbox"
                  checked={activeTenants.includes(tenant)}
                  onChange={(event) => toggleTenant(tenant, event.target.checked)}
                />
                <span
                  className="chip-swatch"
                  style={{ background: tenantColors[tenant] || "#1f6feb" }}
                />
                {tenant}
              </label>
            ))}
            <div className="filter-actions">
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onTenantsChange(availableTenants)}
              >
                Select All
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onTenantsChange(availableTenants.slice(0, 1))}
              >
                First Tenant
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onTenantsChange(availableTenants.slice(0, 3))}
              >
                First 3
              </button>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => onTenantsChange([])}>
                Clear
              </button>
            </div>
          </div>
        )}
      </details>
    </>
  );
};
