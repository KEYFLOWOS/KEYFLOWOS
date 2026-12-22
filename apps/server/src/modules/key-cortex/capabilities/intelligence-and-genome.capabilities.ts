import type { ModuleCapability } from '../key-cortex-connector.types';

export const INTELLIGENCE_AND_GENOME_CAPABILITIES: ModuleCapability[] = [
    // ── 10. GENOME ──────────────────────────────────────────────────────────
    {
      module: 'genome',
      description: 'Business DNA profiling — growth stage, readiness scoring, and strategic recommendations.',
      actions: [
        {
          name: 'get_dna',
          description: 'Retrieve the full business DNA profile.',
          parameters: [
            { name: 'recalculate', type: 'boolean', description: 'Force recalculation', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['What is our business DNA?', 'Show the DNA profile'],
        },
        {
          name: 'get_stage',
          description: 'Get the current growth stage assessment.',
          parameters: [
            { name: 'detailed', type: 'boolean', description: 'Include substage breakdown', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['What growth stage are we in?', 'Show stage assessment'],
        },
        {
          name: 'get_readiness',
          description: 'Check readiness scores for specific initiatives.',
          parameters: [
            { name: 'initiative', type: 'enum', description: 'Initiative type', enumValues: ['automation', 'hiring', 'funding', 'expansion', 'product_launch', 'marketing_scale'], required: false },
          ],
          requiresApproval: false,
          examples: ['Are we ready to hire?', 'Check readiness for automation'],
        },
        {
          name: 'update_dna',
          description: 'Manually update a DNA dimension score.',
          parameters: [
            { name: 'dimension', type: 'enum', description: 'DNA dimension', enumValues: ['revenue', 'operations', 'marketing', 'product', 'team', 'finance', 'customer_success'], required: true },
            { name: 'score', type: 'number', description: 'New score 0-100', required: true },
            { name: 'reason', type: 'string', description: 'Update reason', required: false },
          ],
          requiresApproval: true,
          examples: ['Update revenue DNA score to 75'],
        },
        {
          name: 'trigger_assessment',
          description: 'Run a full genome reassessment.',
          parameters: [
            { name: 'notify', type: 'boolean', description: 'Notify on completion', required: false, default: true },
          ],
          requiresApproval: false,
          examples: ['Run genome assessment', 'Reassess our business DNA'],
        },
      ],
      queries: [
        {
          name: 'get_dna_history',
          description: 'Historical DNA score changes.',
          parameters: [
            { name: 'dimension', type: 'enum', description: 'Filter dimension', enumValues: ['revenue', 'operations', 'marketing', 'product', 'team', 'finance', 'customer_success'], required: false },
            { name: 'from', type: 'date', description: 'Start date', required: false },
          ],
          returns: 'DnaSnapshot[]',
          examples: ['Show DNA history', 'How has revenue DNA changed?'],
        },
        {
          name: 'get_benchmark',
          description: 'Compare DNA against industry benchmarks.',
          parameters: [
            { name: 'industry', type: 'string', description: 'Industry vertical', required: false },
          ],
          returns: 'BenchmarkComparison',
          examples: ['How do we compare to industry peers?', 'Show benchmark data'],
        },
        {
          name: 'get_recommendations',
          description: 'Get strategic recommendations based on DNA.',
          parameters: [
            { name: 'dimension', type: 'enum', description: 'Focus dimension', enumValues: ['revenue', 'operations', 'marketing', 'product', 'team', 'finance', 'customer_success'], required: false },
            { name: 'limit', type: 'number', description: 'Max recommendations', required: false, default: 5 },
          ],
          returns: 'Recommendation[]',
          examples: ['What should we focus on?', 'Get strategic recommendations'],
        },
        {
          name: 'get_growth_trajectory',
          description: 'Projected growth path based on current DNA.',
          parameters: [
            { name: 'monthsAhead', type: 'number', description: 'Projection horizon', required: false, default: 6 },
          ],
          returns: 'GrowthProjection',
          examples: ['Where will we be in 6 months?', 'Show growth trajectory'],
        },
        {
          name: 'get_dna_breakdown',
          description: 'Detailed per-dimension breakdown with gaps.',
          parameters: [],
          returns: 'DnaBreakdown',
          examples: ['Show DNA breakdown', 'What are our weakest areas?'],
        },
      ],
    },

    // ── 11. INTELLIGENCE ────────────────────────────────────────────────────
    {
      module: 'intelligence',
      description: 'AI-powered insights — churn risk, sentiment analysis, opportunity detection, and forecasting.',
      actions: [
        {
          name: 'analyze_sentiment',
          description: 'Run sentiment analysis on a conversation or text.',
          parameters: [
            { name: 'text', type: 'string', description: 'Text to analyze', required: false },
            { name: 'threadId', type: 'id', description: 'Thread to analyze', required: false },
            { name: 'contactId', type: 'id', description: 'Contact scope', required: false },
          ],
          requiresApproval: false,
          examples: ['Analyze sentiment of thread abc123', 'What is the mood of this conversation?'],
        },
        {
          name: 'detect_opportunities',
          description: 'Scan contacts for revenue opportunities.',
          parameters: [
            { name: 'segment', type: 'string', description: 'Target segment/tag', required: false },
            { name: 'minConfidence', type: 'number', description: 'Minimum confidence 0-1', required: false, default: 0.7 },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          requiresApproval: false,
          examples: ['Find upsell opportunities', 'Detect opportunities in VIP segment'],
        },
        {
          name: 'generate_forecast',
          description: 'Predict future metric values.',
          parameters: [
            { name: 'metric', type: 'enum', description: 'Metric to forecast', enumValues: ['revenue', 'contacts', 'bookings', 'churn', 'conversion'], required: true },
            { name: 'horizon', type: 'enum', description: 'Forecast horizon', enumValues: ['1_week', '2_weeks', '1_month', '3_months', '6_months', '1_year'], required: true },
          ],
          requiresApproval: false,
          examples: ['Forecast revenue for next quarter', 'Predict bookings next month'],
        },
        {
          name: 'run_comprehensive_analysis',
          description: 'Run a full business intelligence analysis.',
          parameters: [
            { name: 'scope', type: 'enum', description: 'Analysis scope', enumValues: ['full', 'sales', 'marketing', 'operations', 'financial'], required: false, default: 'full' },
            { name: 'depth', type: 'enum', description: 'Analysis depth', enumValues: ['summary', 'detailed', 'exhaustive'], required: false, default: 'detailed' },
          ],
          requiresApproval: false,
          examples: ['Run full business analysis', 'Deep dive on sales'],
        },
      ],
      queries: [
        {
          name: 'get_churn_risk',
          description: 'Identify contacts at risk of churning.',
          parameters: [
            { name: 'threshold', type: 'number', description: 'Risk score threshold 0-1', required: false, default: 0.6 },
            { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
          ],
          returns: 'ChurnRiskContact[]',
          examples: ['Who is at risk of churning?', 'Show high churn risk contacts'],
        },
        {
          name: 'get_opportunity_pipeline',
          description: 'View current opportunity pipeline with confidence scores.',
          parameters: [
            { name: 'stage', type: 'enum', description: 'Filter by stage', enumValues: ['early', 'qualified', 'proposal', 'negotiation', 'closing'], required: false },
            { name: 'minValue', type: 'number', description: 'Minimum deal value', required: false },
          ],
          returns: 'Opportunity[]',
          examples: ['Show opportunity pipeline', 'List qualified opportunities'],
        },
        {
          name: 'get_sentiment_trends',
          description: 'Track sentiment trends over time.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'channel', type: 'enum', description: 'Filter channel', enumValues: ['sms', 'email', 'whatsapp', 'all'], required: false, default: 'all' },
          ],
          returns: 'SentimentTrend[]',
          examples: ['How has sentiment changed this month?', 'Track sentiment trends'],
        },
        {
          name: 'get_forecast_accuracy',
          description: 'Compare past forecasts to actuals.',
          parameters: [
            { name: 'metric', type: 'enum', description: 'Metric', enumValues: ['revenue', 'contacts', 'bookings', 'churn', 'conversion'], required: true },
          ],
          returns: 'ForecastAccuracy',
          examples: ['How accurate were our forecasts?', 'Check forecast accuracy'],
        },
      ],
    },

    // ── 15. ANALYTICS ───────────────────────────────────────────────────────
    {
      module: 'analytics',
      description: 'Business analytics — dashboards, reports, funnels, cohorts, and custom metrics.',
      actions: [
        {
          name: 'create_dashboard',
          description: 'Build a custom analytics dashboard.',
          parameters: [
            { name: 'name', type: 'string', description: 'Dashboard name', required: true },
            { name: 'widgets', type: 'array', description: 'Widget configurations', required: true },
            { name: 'shared', type: 'boolean', description: 'Share with team', required: false, default: false },
          ],
          requiresApproval: false,
          examples: ['Create dashboard "Sales Overview"'],
        },
        {
          name: 'create_report',
          description: 'Generate a one-time or recurring report.',
          parameters: [
            { name: 'name', type: 'string', description: 'Report name', required: true },
            { name: 'type', type: 'enum', description: 'Report type', enumValues: ['revenue', 'contacts', 'engagement', 'custom'], required: true },
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
            { name: 'schedule', type: 'enum', description: 'Recurrence', enumValues: ['once', 'daily', 'weekly', 'monthly'], required: false, default: 'once' },
          ],
          requiresApproval: false,
          examples: ['Create weekly revenue report'],
        },
        {
          name: 'create_funnel',
          description: 'Define a conversion funnel.',
          parameters: [
            { name: 'name', type: 'string', description: 'Funnel name', required: true },
            { name: 'steps', type: 'array', description: 'Ordered step definitions', required: true },
          ],
          requiresApproval: false,
          examples: ['Create funnel "Lead to Customer"'],
        },
        {
          name: 'track_event',
          description: 'Record a custom analytics event.',
          parameters: [
            { name: 'eventName', type: 'string', description: 'Event key', required: true },
            { name: 'contactId', type: 'id', description: 'Associated contact', required: false },
            { name: 'properties', type: 'object', description: 'Event properties', required: false },
          ],
          requiresApproval: false,
          examples: ['Track event "pricing_page_view"'],
        },
        {
          name: 'export_report',
          description: 'Export a report to CSV/PDF.',
          parameters: [
            { name: 'reportId', type: 'id', description: 'UUID of the report', required: true },
            { name: 'format', type: 'enum', description: 'Export format', enumValues: ['csv', 'pdf', 'xlsx'], required: false, default: 'csv' },
          ],
          requiresApproval: false,
          examples: ['Export report abc123 as CSV'],
        },
      ],
      queries: [
        {
          name: 'get_dashboard',
          description: 'Fetch a dashboard with current data.',
          parameters: [
            { name: 'dashboardId', type: 'id', description: 'UUID of the dashboard', required: true },
          ],
          returns: 'Dashboard',
          examples: ['Show dashboard abc123', 'Open the sales dashboard'],
        },
        {
          name: 'get_funnel_conversion',
          description: 'Compute conversion rate for a funnel.',
          parameters: [
            { name: 'funnelId', type: 'id', description: 'UUID of the funnel', required: true },
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
          ],
          returns: 'FunnelConversion',
          examples: ['What is our lead-to-customer conversion?', 'Show funnel stats'],
        },
        {
          name: 'get_cohort_retention',
          description: 'Calculate cohort retention matrix.',
          parameters: [
            { name: 'cohortType', type: 'enum', description: 'Cohort dimension', enumValues: ['signup_date', 'first_purchase', 'first_booking'], required: true },
            { name: 'periods', type: 'number', description: 'Number of periods', required: false, default: 6 },
          ],
          returns: 'CohortMatrix',
          examples: ['Show customer retention cohorts', 'Get signup cohort analysis'],
        },
        {
          name: 'get_kpis',
          description: 'Fetch core business KPIs.',
          parameters: [
            { name: 'from', type: 'date', description: 'Start date', required: false },
            { name: 'to', type: 'date', description: 'End date', required: false },
          ],
          returns: 'KpiSet',
          examples: ['What are our KPIs?', 'Show core metrics'],
        },
        {
          name: 'get_trend',
          description: 'Time-series trend for a specific metric.',
          parameters: [
            { name: 'metric', type: 'enum', description: 'Metric name', enumValues: ['revenue', 'contacts', 'bookings', 'conversations', 'conversion_rate', 'response_time'], required: true },
            { name: 'granularity', type: 'enum', description: 'Time bucket', enumValues: ['hourly', 'daily', 'weekly', 'monthly'], required: false, default: 'daily' },
            { name: 'from', type: 'date', description: 'Start date', required: true },
            { name: 'to', type: 'date', description: 'End date', required: true },
          ],
          returns: 'TrendPoint[]',
          examples: ['Show revenue trend this month', 'Plot contact growth'],
        },
      ],
    },
];
