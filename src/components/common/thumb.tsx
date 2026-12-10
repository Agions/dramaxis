/**
 * soli-lume v1.1.0 · 缩略图应用适配器
 *
 * 将 @soli-lume/ui 的纯展示型 ThumbnailImage 组件绑定到应用的 useAssets().thumbnail
 */

import { convertFileSrc } from "@tauri-apps/api/core";
import {
  ThumbnailImage as PureThumbnailImage,
  type ThumbnailImageProps as PureProps,
} from "@soli-lume/ui";
import { assetsIpc } from "@soli-lume/ipc";

const defaultFetchThumbnail: NonNullable<PureProps["fetchThumbnail"]> = (
  path,
  width,
) => assetsIpc.thumbnail(path, width);

export interface ThumbnailImageProps extends Omit<PureProps, "fetchThumbnail"> {
  fetchThumbnail?: PureProps["fetchThumbnail"];
}

export function ThumbnailImage(props: ThumbnailImageProps) {
  return (
    <PureThumbnailImage
      fetchThumbnail={props.fetchThumbnail ?? defaultFetchThumbnail}
      resolveSrc={props.resolveSrc ?? convertFileSrc}
      {...props}
    />
  );
}
