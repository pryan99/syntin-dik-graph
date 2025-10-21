import { colorForRecipe } from "@graph/colors";
import { formatRecipeLabel } from "@utils/format";

type GraphLegendProps = {
  recipes: string[];
};

export const GraphLegend = ({ recipes }: GraphLegendProps) => (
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
    <div className="legend-recipes">
      {recipes.map((recipe) => (
        <span key={recipe} className="recipe-chip">
          <span className="swatch" style={{ background: colorForRecipe(recipe) }} />
          {formatRecipeLabel(recipe)}
        </span>
      ))}
    </div>
  </details>
);
