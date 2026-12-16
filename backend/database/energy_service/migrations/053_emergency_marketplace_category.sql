INSERT INTO service_categories (code, name, summary, icon_key, sort_order, status)
VALUES (
  'emergency_marketplace',
  'Emergency Service',
  'Urgent electrical, panel, controls, drive, and equipment response.',
  'bolt',
  999,
  'active'
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    summary = EXCLUDED.summary,
    icon_key = EXCLUDED.icon_key,
    sort_order = EXCLUDED.sort_order,
    status = 'active',
    updated_at = NOW();

INSERT INTO service_steps (category_id, code, title, summary, step_kind, sort_order, status)
SELECT id, 'emergency_type', 'Emergency type', 'Select the problem that needs urgent attention.', 'choice', 1, 'active'
FROM service_categories
WHERE code = 'emergency_marketplace'
ON CONFLICT (category_id, code) DO UPDATE
SET title = EXCLUDED.title,
    summary = EXCLUDED.summary,
    step_kind = EXCLUDED.step_kind,
    sort_order = EXCLUDED.sort_order,
    status = 'active',
    updated_at = NOW();

INSERT INTO service_options (step_id, code, name, summary, sort_order, status)
SELECT step.id, item.code, item.label, item.summary, item.sort_order, 'active'
FROM service_steps step
JOIN service_categories category ON category.id = step.category_id
JOIN app_catalog_items item ON item.group_code = 'emergency_problem' AND item.status = 'active'
WHERE category.code = 'emergency_marketplace'
  AND step.code = 'emergency_type'
ON CONFLICT (step_id, code) DO UPDATE
SET name = EXCLUDED.name,
    summary = EXCLUDED.summary,
    sort_order = EXCLUDED.sort_order,
    status = 'active',
    updated_at = NOW();
