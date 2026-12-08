import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ownerHome, ownerHomePreview } from "@/lib/owner-portal.functions";
import { useOwnerPreview } from "@/lib/owner-preview";
import { useDemo } from "@/components/DemoProvider";

/** The same real-owner or Admin read-only preview context on every owner record page. */
export function useOwnerRecordHome(home: string | undefined) {
  const { ownerPreview } = useOwnerPreview();
  const { demoMode } = useDemo();
  const preview = Boolean(ownerPreview) || demoMode;
  const load = useServerFn(ownerHome);
  const loadPreview = useServerFn(ownerHomePreview);
  const query = useQuery({
    queryKey: ["owner-home", "record-page", preview ? ownerPreview?.programId ?? "demo" : "owner"],
    queryFn: () => preview ? loadPreview({ data: { programId: ownerPreview?.programId ?? null, demo: !ownerPreview && demoMode } }) : load(),
  });
  const data = query.data?.linked ? query.data : null;
  const properties = (data?.properties ?? []).filter((property) => property.inclusionStatus === "included" && property.currentAccess !== false);
  const selectedHome = home && properties.some((property) => property.propertyId === home) ? home : null;
  const propertyIds = selectedHome ? [selectedHome] : properties.map((property) => property.propertyId);
  return { data, preview, properties, selectedHome, propertyIds, query };
}
