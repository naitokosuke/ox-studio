import { shallowRef } from "vue";
import { api } from "../../app/api.ts";
import type { PreviewImage } from "../preview/protocol.ts";
import { convertImage, imageName } from "./convert.ts";

export const useImages = (readPath: () => string, readMaxWidth: () => number) => {
  const drafted = shallowRef<PreviewImage[]>([]);
  const address = (name: string): string =>
    `/api/draft/image?path=${encodeURIComponent(readPath())}&name=${encodeURIComponent(name)}`;

  const load = async (names: string[]): Promise<void> => {
    drafted.value = await Promise.all(
      names.map(async (name) => {
        const response = await fetch(address(name));
        return {
          name,
          type: response.headers.get("content-type") ?? "",
          bytes: await response.arrayBuffer(),
        };
      }),
    );
  };

  const add = async (file: File, published: string[]): Promise<string> => {
    const converted = await convertImage(file, readMaxWidth()).catch(() => {
      throw new Error(`${file.name} cannot be read as an image by this browser.`);
    });
    const taken = new Set([...published, ...drafted.value.map((image) => image.name)]);
    const name = imageName(file.name, converted.extension, taken);
    await api(address(name), { method: "PUT", body: converted.blob });
    drafted.value = [
      ...drafted.value,
      { name, type: converted.blob.type, bytes: await converted.blob.arrayBuffer() },
    ];
    return name;
  };

  const clear = (): void => {
    drafted.value = [];
  };

  return { drafted, load, add, clear };
};
