/**
 * Business Genome Web API Barrel (DM-03).
 *
 * Decomposed from a 2,393-line monolith into 9 acyclic bounded-context modules
 * (Parnas 1972; Evans 2003; Martin 2017 CCP; Fowler 2018 Extract Module).
 * All public exports remain 100% backward compatible via this barrel.
 */
export * from "./business-genome/core-types";
export * from "./business-genome/recommendations-and-experiments";
export * from "./business-genome/constitution-and-governance";
export * from "./business-genome/departments";
export * from "./business-genome/finance";
export * from "./business-genome/customer-sales";
export * from "./business-genome/operations";
export * from "./business-genome/marketing-growth";
export * from "./business-genome/cross-domain";
