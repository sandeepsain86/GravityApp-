import { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { DEMO_MODE_ENABLED } from '../../../config/demoMode';
import { marketplaceApi } from '../../../api/resources';
import { AppBar } from '../../../components/AppBar';
import { Banner } from '../../../components/Banner';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Glyph } from '../../../components/Glyph';
import { Screen } from '../../../components/Screen';
import { Card } from '../../../components/ui/Card';
import { useCompanySites } from '../../../flows/useCompanySites';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { money } from './marketplaceView';
import { useMarketplaceCart } from './useMarketplaceCart';

export function MarketplaceCheckoutScreen() {
  const navigation = useNavigation();
  const { colors, radius, type } = useTheme();
  const { cart, busy, error, setError } = useMarketplaceCart();
  const { sites, loading: sitesLoading, error: sitesError, reload: reloadSites } = useCompanySites();
  const [selectedSite, setSelectedSite] = useState('');
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);

  const siteId = selectedSite || (sites.find((site) => site.isPrimary) || sites[0] || {}).id || '';

  useFocusEffect(useCallback(() => {
    reloadSites();
  }, [reloadSites]));

  async function placeOrder() {
    if (placingRef.current) return;
    if (!siteId) {
      setError('Select a delivery site to continue.');
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    setError('');
    try {
      const result = await marketplaceApi.checkout({
        siteId,
        paymentMode: DEMO_MODE_ENABLED ? 'sandbox' : 'provider',
      });
      if (result.payment?.paymentUrl) {
        try {
          await Linking.openURL(result.payment.paymentUrl);
        } catch (_error) {
          result.message = 'Your order is awaiting payment. Open My Orders to reopen the secure payment link.';
        }
      }
      navigation.replace('MarketplaceConfirmed', { result, siteId });
    } catch (err) {
      const orderId = err?.details?.orderId;
      if (orderId) {
        try {
          const order = await marketplaceApi.order(orderId);
          navigation.replace('MarketplaceConfirmed', {
            result: {
              order,
              payment: order.payment,
              message: err?.details?.status === 'payment_failed'
                ? 'Payment could not be started. Add the products to your cart and try again.'
                : 'The order is saved and waiting for payment. Reopen its payment link from My Orders.',
            },
            siteId,
          });
          return;
        } catch (_statusError) {
          setError(`${getErrorMessage(err)} Order #${orderId} is saved; check My Orders before retrying.`);
          return;
        }
      }
      setError(getErrorMessage(err));
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }

  return (
    <Screen
      header={<AppBar title="Checkout" onBack={() => navigation.goBack()} />}
      headerColor={colors.background}
    >
      <Banner message={error || sitesError} />
      {cart.currencyConflict ? (
        <Banner message="Remove items until all products use the same currency before checkout." tone="warning" />
      ) : null}
      {cart.hasUnavailableItems ? (
        <Banner message="Remove unavailable or over-stocked items from your cart before checkout." tone="warning" />
      ) : null}
      <Text style={[type.label, { color: colors.text }]}>Delivery Address</Text>
      {sitesLoading ? <Text style={type.muted}>Loading company sites…</Text> : null}
      {!sitesLoading && !sites.length ? (
        <EmptyState title="No delivery sites found" message="Add an active company site in Profile before checkout." />
      ) : sites.map((site) => {
        const selected = siteId === site.id;
        return (
          <Pressable
            key={site.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => setSelectedSite(site.id)}
          >
            <Card style={selected ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
              <View style={styles.site}>
                <View style={[styles.siteIcon, { backgroundColor: colors.primaryLight, borderRadius: radius.chip }]}>
                  <Glyph name="plant" color={colors.primary} size={18} />
                </View>
                <View style={styles.copy}>
                  <Text style={type.heading}>{site.siteName}{site.isPrimary ? ' · Primary' : ''}</Text>
                  <Text style={type.small}>{[site.fullAddress || site.address, site.city, site.state].filter(Boolean).join(', ')}</Text>
                </View>
                <View style={[
                  styles.check,
                  {
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
                >
                  {selected ? <Glyph name="check" color={colors.textOnPrimary} size={12} /> : null}
                </View>
              </View>
            </Card>
          </Pressable>
        );
      })}
      <Button
        title="+ Add New Site"
        variant="secondary"
        onPress={() => {
          const parent = navigation.getParent();
          if (parent) parent.navigate('SitesList');
        }}
      />

      <Text style={[type.label, { color: colors.text }]}>Order Summary</Text>
      <Card>
        {cart.items.map((item) => (
          <View key={item.productId} style={styles.summary}>
            <Text style={[type.body, styles.copy]}>{item.name} × {item.quantity}</Text>
            <Text style={type.heading}>{money(item.price * item.quantity, item.currency)}</Text>
          </View>
        ))}
        <View style={styles.summary}>
          <Text style={type.heading}>Total</Text>
          {cart.currencyConflict ? (
            <Text style={type.body}>Resolve the currency conflict to calculate the total.</Text>
          ) : (
            <Text style={[type.heading, { color: colors.accentText }]}>{money(cart.subtotal, cart.currency)}</Text>
          )}
        </View>
      </Card>

      <Text style={[type.label, { color: colors.text }]}>Payment</Text>
      <Banner
        tone={DEMO_MODE_ENABLED ? 'warning' : 'info'}
        message={DEMO_MODE_ENABLED
          ? 'Demo checkout completes without charging money.'
          : 'Secure Razorpay checkout opens after you place the order. The order is confirmed only after payment is captured.'}
      />
      <Button
        title={DEMO_MODE_ENABLED ? 'Complete Demo Order' : 'Pay & Place Order'}
        variant="success"
        loading={placing || busy}
        disabled={!cart.items.length || cart.hasUnavailableItems || cart.currencyConflict || sitesLoading || !sites.length}
        onPress={placeOrder}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  site: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  siteIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
  },
});
