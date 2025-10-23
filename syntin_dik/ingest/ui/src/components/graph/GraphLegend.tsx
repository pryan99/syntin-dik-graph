import { colorForRecipe } from "@graph/colors";
import { formatRecipeLabel } from "@utils/format";

type GraphLegendProps = {
  recipes: string[];
  tenantColors: Record<string, string>;
};

export const GraphLegend = ({ recipes, tenantColors }: GraphLegendProps) => {
  const tenantEntries = Object.entries(tenantColors);
  const primitives: Array<{ label: string; className: string }> = [
    { label: "Asset Anchor", className: "asset" },
    { label: "Person Node", className: "person" },
    { label: "Behavior Node", className: "behavior" },
    { label: "Derived Link", className: "link" },
    { label: "Behavior Link", className: "behavior-link" },
    { label: "Tenant Cluster", className: "tenant" },
  ];
  return (
    <details className="overlay-section" open>
      <summary>Legend</summary>
      <div className="legend-content">
        <div className="legend-group">
          <p className="legend-subtitle">Graph Primitives</p>
          <div className="legend-grid">
            {primitives.map((primitive) => (
              <span key={primitive.label} className="legend-item">
                <span className={`legend-swatch ${primitive.className}`} />
                <span className="legend-item__label">{primitive.label}</span>
              </span>
            ))}
          </div>
        </div>
        {recipes.length > 0 && (
          <div className="legend-group">
            <p className="legend-subtitle">Recipes</p>
            <div className="legend-grid">
              {recipes.map((recipe) => (
                <span key={recipe} className="legend-item">
                  <span className="legend-swatch" style={{ background: colorForRecipe(recipe) }} />
                  <span className="legend-item__label">{formatRecipeLabel(recipe)}</span>
                </span>
              ))}
            </div>
          </div>
        )}
        {tenantEntries.length > 0 && (
          <div className="legend-group">
            <p className="legend-subtitle">Tenants</p>
            <div className="legend-grid">
              {tenantEntries.map(([tenant, color]) => (
                <span key={tenant} className="legend-item">
                  <span className="legend-swatch" style={{ background: color }} />
                  <span className="legend-item__label">{tenant}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
};
