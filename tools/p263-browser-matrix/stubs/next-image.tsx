import React from "react";
export default function Image(props: any) { const { fill, priority, unoptimized, ...rest } = props; return <img {...rest} />; }
