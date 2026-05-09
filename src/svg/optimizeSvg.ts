import { optimize } from "svgo";

export function optimizeSvg(svgString: string): string {
  const result = optimize(svgString, {
    multipass: true,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            removeViewBox: false,
          },
        },
      },
      "removeDimensions",
      {
        name: "removeAttrs",
        params: {
          attrs: ["data-processed"],
        },
      },
    ],
  });

  return result.data;
}
