declare module "utif" {
  interface UtifIfd {
    width: number;
    height: number;
    t256?: number[];
    [key: string]: unknown;
  }
  const UTIF: {
    decode(buffer: ArrayBuffer | Uint8Array): UtifIfd[];
    decodeImage(buffer: ArrayBuffer | Uint8Array, ifd: UtifIfd): void;
    toRGBA8(ifd: UtifIfd): Uint8Array;
  };
  export default UTIF;
}
