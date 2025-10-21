type GraphToolbarProps = {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  showAnchors: boolean;
  onToggleAnchors: (value: boolean) => void;
};

export const GraphToolbar = ({ onZoomIn, onZoomOut, onReset, showAnchors, onToggleAnchors }: GraphToolbarProps) => (
  <div className="overlay-actions">
    <button type="button" title="Zoom In" onClick={onZoomIn} className="btn btn--icon btn--ghost">
      +
    </button>
    <button type="button" title="Zoom Out" onClick={onZoomOut} className="btn btn--icon btn--ghost">
      −
    </button>
    <button type="button" title="Reset View" onClick={onReset} className="btn btn--icon btn--ghost">
      ⟳
    </button>
    <label className="filter-option" title="Toggle asset anchors">
      <input
        type="checkbox"
        checked={showAnchors}
        onChange={(event) => onToggleAnchors(event.target.checked)}
      />
      Anchors
    </label>
  </div>
);
