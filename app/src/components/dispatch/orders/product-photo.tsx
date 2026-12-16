import { Package } from "lucide-react";

export function ProductPhoto({
  imageId,
  name,
}: {
  imageId?: string | null;
  name: string;
}) {
  if (imageId) {
    return (
      <img
        className="goods"
        src={`/api/product-images/${imageId}`}
        alt={name}
      />
    );
  }
  return (
    <span className="goods" aria-hidden="true">
      <Package size={20} />
    </span>
  );
}
