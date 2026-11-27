/** Navigation at the edges of reflowed content, including the isolated EPUB frame. */
export const REFLOW_NAVIGATION_STYLES = `
  .nav {
    display: block;
    min-height: 40px;
    min-width: 40px;
    margin: 16px auto;
    padding: 0 16px;
    border: 1px solid currentColor;
    border-radius: var(--radius-control);
    background: transparent;
    color: inherit;
    font: 15px var(--ui, inherit);
    cursor: pointer;
  }
  .nav:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;
