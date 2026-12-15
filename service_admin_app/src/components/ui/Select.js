import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useFormNavigationField } from '../forms/FormNavigation';
import { Glyph } from '../Glyph';
import { BottomSheet } from './BottomSheet';

export function Select({
  label,
  value,
  placeholder = 'Select',
  options = [],
  onChange,
  error,
  helper,
  loading = false,
  emptyMessage,
  searchable = false,
  searchPlaceholder = 'Search options...',
  searchAccessibilityLabel,
}) {
  const { colors, radius, type } = useTheme();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const fieldRef = useRef(null);
  const selected = options.find((option) => option.value === value);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleOptions = normalizedQuery
    ? options.filter((option) => (
      `${option.label || ''} ${option.value || ''}`.toLowerCase().includes(normalizedQuery)
    ))
    : options;
  const searchLabel = searchAccessibilityLabel || `Search ${label || 'options'}`;
  const focusField = useCallback(() => {
    if (options.length) {
      setSearchQuery('');
      setOpen(true);
    }
  }, [options.length]);
  const formField = useFormNavigationField(focusField, options.length > 0, fieldRef);

  return (
    <View ref={fieldRef} collapsable={false} style={styles.wrap}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label || placeholder}
        accessibilityState={{ expanded: open, disabled: options.length === 0 }}
        disabled={options.length === 0}
        onPress={() => {
          formField.activate();
          setSearchQuery('');
          setOpen(true);
        }}
        style={[
          styles.field,
          {
            borderColor: error ? colors.danger : colors.border,
            borderRadius: radius.input,
            backgroundColor: error ? colors.dangerSurface : 'rgba(255, 255, 255, 0.06)',
          },
        ]}
      >
        <Text
          style={[styles.value, { color: selected ? colors.text : colors.placeholder }]}
        >
          {selected ? selected.label : placeholder}
        </Text>
        <Glyph name="chevron" color={colors.textTertiary} size={18} />
      </Pressable>
      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
      ) : options.length === 0 && loading ? (
        <Text style={[styles.emptyMessage, { color: colors.textTertiary }]}>Loading choices…</Text>
      ) : options.length === 0 ? (
        <Text style={[styles.emptyMessage, { color: emptyMessage ? colors.danger : colors.warning }]}>
          {emptyMessage || 'Choices are not available for this field. Please try again later or contact support.'}
        </Text>
      ) : helper ? (
        <Text style={type.small}>{helper}</Text>
      ) : null}
      <BottomSheet
        visible={open}
        title={label || placeholder}
        onClose={() => {
          setOpen(false);
          setSearchQuery('');
        }}
        headerContent={searchable ? (
          <View
            style={[
              styles.searchField,
              {
                borderColor: colors.border,
                borderRadius: radius.input,
                backgroundColor: colors.surfaceSecondary,
              },
            ]}
          >
            <Glyph name="search" color={colors.textTertiary} size={18} />
            <TextInput
              accessibilityLabel={searchLabel}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={searchPlaceholder}
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: colors.text }]}
            />
            {searchQuery ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearchQuery('')}
                style={styles.clearSearch}
              >
                <Glyph name="close" color={colors.textTertiary} size={18} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      >
        {visibleOptions.length === 0 ? (
          <Text style={[styles.noResults, { color: colors.textTertiary }]}>
            No matching options.
          </Text>
        ) : null}
        {visibleOptions.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={String(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
                formField.advance();
              }}
              style={[styles.option, { borderBottomColor: colors.border }]}
            >
              <Text style={[
                type.body,
                styles.optionLabel,
                active ? styles.selectedOption : styles.optionText,
                { color: active ? colors.primary : colors.text },
              ]}>
                {option.label}
              </Text>
              {active ? <Glyph name="check" color={colors.primary} size={18} /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  field: {
    minHeight: 58,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  value: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
  },
  searchField: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 4,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingVertical: 10,
    fontSize: 14,
  },
  clearSearch: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyMessage: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionLabel: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
  },
  optionText: {
    fontWeight: '400',
  },
  selectedOption: {
    fontWeight: '600',
  },
  noResults: {
    paddingVertical: 16,
    textAlign: 'center',
  },
});
