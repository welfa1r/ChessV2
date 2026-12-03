import { useEffect, useState } from "react";
import { getVolume, setVolume } from "./fx/sfx";

export default function VolumeControl() {
  const [level, setLevel] = useState(100);
  useEffect(() => setLevel(Math.round(getVolume() * 100)), []);
  return <details className="volumeControl">
    <summary>Volumen</summary>
    <label>Volumen general · {level} %
      <input type="range" min={0} max={100} step={1} value={level} aria-valuetext={level + " %"}
        onChange={event => {
          const value = Number(event.target.value);
          setLevel(value);
          setVolume(value / 100);
        }} />
    </label>
  </details>;
}
