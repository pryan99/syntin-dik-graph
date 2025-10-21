import { colorForRecipe } from "@graph/colors";
import { formatRecipeLabel } from "@utils/format";

type GraphLegendProps = {
  recipes: string[];
  tenantColors: Record<string, string>;
};

export const GraphLegend = ({ recipes, tenantColors }: GraphLegendProps) => {
  const tenantEntries = Object.entries(tenantColors);
  return (
    <details className="overlay-section" open>
      <summary>Legend</summary>
      <ul>
        <li>
          <span className="legend-swatch asset" />Asset Anchor
        </li>
        <li>
          <span className="legend-swatch person" />Person Node
        </li>
        <li>
          <span className="legend-swatch link" />Derived Link
        </li>
        <li>
          <span className="legend-swatch tenant" />Tenant Cluster
        </li>
      </ul>
      {recipes.length > 0 && (
        <div>
          <p className="legend-subtitle">Recipes</p>
          <div className="legend-recipes">
            {recipes.map((recipe) => (
              <span key={recipe} className="chip chip--accent">
                <span className="chip-swatch" style={{ background: colorForRecipe(recipe) }} />
                {formatRecipeLabel(recipe)}
              </span>
            ))}
          </div>
        </div>
      )}
      {tenantEntries.length > 0 && (
        <div>
          <p className="legend-subtitle">Tenants</p>
          <div className="legend-recipes">
            {tenantEntries.map(([tenant, color]) => (
              <span key={tenant} className="chip">
                <span className="chip-swatch" style={{ background: color }} />
                {tenant}
              </span>
            ))}
          </div>
        </div>
      )}
    </details>
  );
};
