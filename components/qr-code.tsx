import QRCode from "qrcode";

// Empty squares that every QR code needs around it
const MARGIN = 4;

/**
 * Draw a QR code on the server, sharp at any size.
 *
 * Args :
 * text (string): content of the QR code.
 * label (string): description for screen readers.
 *
 * Return :
 * The image (JSX.Element)
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, data } = QRCode.create(text).modules;
  const squares: string = Array.from(data, (isDark, index) =>
    isDark ? `M${(index % size) + MARGIN} ${Math.floor(index / size) + MARGIN}h1v1h-1z` : "").join("");
  const side: number = size + 2 * MARGIN;
  return (
    <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges" className="w-full">
      <rect width={side} height={side} fill="#ffffff" />
      <path d={squares} fill="#000000" />
    </svg>
  );
}
