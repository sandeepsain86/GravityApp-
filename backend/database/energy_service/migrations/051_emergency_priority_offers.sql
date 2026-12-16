UPDATE app_catalog_items
SET label = 'Critical',
    summary = '30 min response target',
    meta = '{"minutes":30,"minimumOffer":200,"maximumOffer":700,"increment":30}'::jsonb
WHERE group_code = 'emergency_sla' AND code = 'critical';

UPDATE app_catalog_items
SET label = 'Urgent',
    summary = 'Within 2h or 5h',
    meta = '{"minimumOffer":120,"maximumOffer":700,"increment":30}'::jsonb
WHERE group_code = 'emergency_sla' AND code = 'urgent';

UPDATE app_catalog_items
SET label = 'Standard',
    summary = 'Choose date and time',
    meta = '{"minimumOffer":0,"maximumOffer":0}'::jsonb
WHERE group_code = 'emergency_sla' AND code = 'standard';
