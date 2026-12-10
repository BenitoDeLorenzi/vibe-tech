"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

export function SearchToolbarInput({ initialValue, placeholder }: {
  initialValue: string;
  placeholder: string;
}) {
  const [value, setValue] = useState(initialValue);

  return (
    <Input
      className="h-9 pl-9"
      name="q"
      placeholder={placeholder}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}
