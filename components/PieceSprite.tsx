// Pieza renderizada en Blender (scripts/blender/render_pieces.py) a partir de chess.glb.
// Hay un sprite por color de jugador y tipo de pieza en public/pieces/<color>-<tipo>.webp.

const COLOR_FILE = ["red", "blue", "yellow", "green"] as const;
const NAMES: Record<string, string> = { K: "rey", Q: "dama", R: "torre", B: "alfil", N: "caballo", P: "peón" };

export function pieceSrc(owner: number, type: string): string {
  return `/pieces/${COLOR_FILE[owner]}-${type}.webp`;
}

export default function PieceSprite({ owner, type }: { owner: number; type: string }) {
  return <img className="pieceImg" src={pieceSrc(owner, type)} alt={NAMES[type] ?? ""} draggable={false} />;
}
