"use client";

import React, { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";

export function DrivePickerLazy({
  businessId,
  onSelect,
  allowedMimeTypes,
}: {
  businessId: string;
  onSelect: (file: { id: string; name: string; mimeType: string }) => void;
  allowedMimeTypes?: string[];
}) {
  const [Component, setComponent] = React.useState<React.ComponentType<{
    businessId: string;
    onSelect: (file: { id: string; name: string; mimeType: string }) => void;
    allowedMimeTypes?: string[];
    pickerTitle?: string;
  }> | null>(null);

  React.useEffect(() => {
    import("../../profile/components/google-drive-browser").then((mod) => {
      setComponent(() => mod.default);
    });
  }, []);

  if (!Component) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Component
      businessId={businessId}
      onSelect={onSelect}
      allowedMimeTypes={allowedMimeTypes}
      pickerTitle="Select a receipt file"
    />
  );
}
