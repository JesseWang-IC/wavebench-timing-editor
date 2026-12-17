import { parseRichText } from '../model/rich-text.ts';

type Props = {
  text: string;
  parseTimingNotation?: boolean;
  subDy?: number;
};

/**
 * Renders crisp vector SVG subscripts using <tspan> so subscripts inherit
 * IBM Plex Mono / Inter instead of falling back to Cambria Math.
 */
export default function RichSvgText({ text, parseTimingNotation = false, subDy = 2.6 }: Props) {
  const runs = parseRichText(text, parseTimingNotation);
  let inSub = false;

  return (
    <>
      {runs.map((run, idx) => {
        const isSub = Boolean(run.sub);
        let dy: number | undefined;
        let fontSize: string | undefined;

        if (isSub && !inSub) {
          dy = subDy;
          fontSize = '74%';
          inSub = true;
        } else if (!isSub && inSub) {
          dy = -subDy;
          inSub = false;
        }

        if (dy === undefined && !fontSize && !run.italic) {
          return <tspan key={idx}>{run.text}</tspan>;
        }

        return (
          <tspan
            key={idx}
            dy={dy}
            fontSize={fontSize}
            fontStyle={run.italic ? 'italic' : undefined}
          >
            {run.text}
          </tspan>
        );
      })}
    </>
  );
}
