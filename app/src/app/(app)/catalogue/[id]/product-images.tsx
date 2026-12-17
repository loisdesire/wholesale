"use client";

import { useActionState } from "react";
import { ImagePlus, X } from "lucide-react";
import { ZoomableImage } from "@/components/zoomable-image";
import {
  uploadProductImageAction,
  deleteProductImageAction,
  type ProductImageState,
} from "../actions";

function DeleteImageButton({ productId, imageId }: { productId: string; imageId: string }) {
  const [, formAction, pending] = useActionState<ProductImageState, FormData>(
    () => deleteProductImageAction(productId, imageId),
    { error: null },
  );
  return (
    <form action={formAction}>
      <button
        type="submit"
        disabled={pending}
        aria-label="Remove photo"
      >
        <X size={14} />
      </button>
    </form>
  );
}

export function ProductImages({
  productId,
  images,
}: {
  productId: string;
  images: { id: string }[];
}) {
  const [state, formAction, pending] = useActionState<ProductImageState, FormData>(
    uploadProductImageAction.bind(null, productId),
    { error: null },
  );

  return (
    <div className="flex flex-col gap-3">
      <form action={formAction}>
        <label className="photoDrop">
          <ImagePlus size={20} />
          <span>{pending ? "Uploading..." : "Add photos"}</span>
          <small>Colours or angles, up to 8. JPG, PNG or WebP, 5 MB each</small>
          <input
            type="file"
            name="file"
            multiple
            aria-label="Choose photos"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={pending}
            onChange={(e) => {
              if (e.target.files?.length) e.currentTarget.form?.requestSubmit();
            }}
          />
        </label>
        {state.error && <p role="alert">{state.error}</p>}
      </form>

      {images.length > 0 && (
        <div className="photoStrip">
          {images.map((img) => (
            <div key={img.id}>
              <ZoomableImage
                src={`/api/product-images/${img.id}`}
                alt="Product photo"
                className="goods"
              />
              <DeleteImageButton productId={productId} imageId={img.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
