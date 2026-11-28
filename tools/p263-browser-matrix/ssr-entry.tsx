import React from "react";
import { renderToString } from "react-dom/server";
import { SsrSheet } from "./ssr-sheet";
process.stdout.write(renderToString(<SsrSheet />));
