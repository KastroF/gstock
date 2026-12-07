import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { computeCost, describePrice, suggestPrice, type MarginMethod } from '@gstock/shared';
import { BackButton, Banner, Body, Button, Chip, Eyebrow, Field, Reveal, Screen, Steps, Title } from '../components/ui';
import { Card, Label, NumberField, OptionPicker, Row, Toggle } from '../components/form';
import { productsApi, type CatalogOptions, type Category } from '../api/products';
import { errorText, fieldErrors } from './errors';
import { money, optionLabel, pct, qty as fmtQty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, type Filled } from '../voice/VoiceAssist';
import { readJSON, writeJSON } from '../offline/storage';
import { useSession } from '../store/session';
import type { ProductVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'ProductForm'>;
type PkDraft = { id: number; presentationCode: string | null; qty: string; purchasable: boolean; sellable: boolean };
type Pk = { key: string; label: string; qtyInBase: number; purchasable: boolean; sellable: boolean };

const METHODS: MarginMethod[] = ['MARKUP_ON_COST', 'MARGIN_ON_PRICE', 'FIXED_PROFIT'];

/**
 * Assistant de création d'un produit en 4 étapes. Le coût de revient et le
 * prix suggéré s'affichent en direct grâce au moteur partagé ; le serveur
 * refait tous les calculs à l'enregistrement.
 */
export default function ProductFormScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [options, setOptions] = useState<CatalogOptions | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Étape 1
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [bulk, setBulk] = useState<boolean | null>(null);
  const [priceConfirmed, setPriceConfirmed] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [nature, setNature] = useState<string | null>(null);
  const [presentation, setPresentation] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  // Étape 2
  const [baseUnit, setBaseUnit] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<PkDraft[]>([]);
  // Étape 3
  const [purchaseKey, setPurchaseKey] = useState('base');
  const [unitPrice, setUnitPrice] = useState('');
  const [qtyBought, setQtyBought] = useState('1');
  const [fees, setFees] = useState('');
  const [method, setMethod] = useState<MarginMethod>('MARKUP_ON_COST');
  const [marginValue, setMarginValue] = useState('');
  const [salePrices, setSalePrices] = useState<Record<string, string>>({});
  // Étape 4
  const [initKey, setInitKey] = useState('base');
  const [initQty, setInitQty] = useState('');
  const [threshold, setThreshold] = useState('');

  // Listes du commerce (natures, unités, catégories…) : la dernière copie connue s'affiche tout de suite,
  // le serveur la met à jour ensuite. Sans copie, un message de chargement remplace l'écran vide.
  const { structure } = useSession();
  const cacheKey = `gstock.catalog.${structure?.id || 'none'}`;
  const load = async () => {
    setLoadError('');
    let cached = false;
    if (!options) {
      const c = await readJSON<{ options: CatalogOptions; categories: Category[] } | null>(cacheKey, null);
      if (c) {
        cached = true;
        setOptions(c.options);
        setCategories(c.categories);
      }
    }
    try {
      const [o, c] = await Promise.all([productsApi.options(), productsApi.categories()]);
      setOptions(o);
      setCategories(c.items);
      writeJSON(cacheKey, { options: o, categories: c.items });
    } catch (e) {
      if (!cached && !options) setLoadError(errorText(t, e));
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opts = (kind: keyof CatalogOptions) => (options?.[kind] || []).map((o) => ({ code: o.code, label: optionLabel(kind, o.code, o.label) }));
  const labelOf = (kind: keyof CatalogOptions, code: string | null) =>
    code ? optionLabel(kind, code, options?.[kind].find((o) => o.code === code)?.label) : '';

  const addOption = (kind: keyof CatalogOptions) => async (label: string) => {
    const o = await productsApi.addOption(kind, label);
    setOptions((cur) => (cur && !cur[kind].some((x) => x.code === o.code) ? { ...cur, [kind]: [...cur[kind], o] } : cur));
    return o.code;
  };
  const addCategory = async (label: string) => {
    const { category } = await productsApi.addCategory(label);
    setCategories((cur) => (cur.some((c) => c._id === category._id) ? cur : [...cur, category]));
    return category._id;
  };

  // L'unité vendue donne la présentation (« Sachet » → présentation Sachet ; « Verre », « kg »… → Pièce).
  const pickBaseUnit = (code: string) => {
    setBaseUnit(code);
    setPresentation(options?.PRESENTATION.some((o) => o.code === code) ? code : 'PIECE');
  };
  const chooseBulk = (v: boolean) => {
    setBulk(v);
    if (v && !drafts.length) addDraft();
    if (!v) {
      setDrafts([]);
      setPurchaseKey('base');
      setInitKey('base');
    }
  };
  const fullName = [name.trim(), content.trim()].filter(Boolean).join(' ');

  const baseLabel = labelOf('UNIT', baseUnit) || t('detail.base');
  const pks: Pk[] = useMemo(
    () => [
      { key: 'base', label: baseLabel, qtyInBase: 1, purchasable: true, sellable: true },
      ...drafts
        .filter((d) => d.presentationCode && (toInt(d.qty) || 0) >= 2)
        .map((d) => ({
          key: `p${d.id}`,
          label: t('form.packagingLabel', { type: labelOf('PRESENTATION', d.presentationCode), qty: d.qty }),
          qtyInBase: toInt(d.qty)!,
          purchasable: d.purchasable,
          sellable: d.sellable,
        })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drafts, baseLabel, options],
  );
  const pkOf = (key: string) => pks.find((p) => p.key === key) || pks[0];

  const addDraft = () => {
    const id = Date.now();
    setDrafts((d) => [...d, { id, presentationCode: 'CARTON', qty: '', purchasable: true, sellable: false }]);
    if (!drafts.length) {
      // Premier conditionnement (souvent le carton) : c'est en général ainsi qu'on achète et qu'on compte.
      setPurchaseKey(`p${id}`);
      setInitKey(`p${id}`);
    }
  };
  const updateDraft = (id: number, patch: Partial<PkDraft>) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const removeDraft = (id: number) => {
    setDrafts((d) => d.filter((x) => x.id !== id));
    if (purchaseKey === `p${id}`) setPurchaseKey('base');
    if (initKey === `p${id}`) setInitKey('base');
  };

  // Note vocale : tout le formulaire (les 4 étapes) est pré-rempli ; on vérifie étape par étape.
  const fromVoice = (f: ProductVoice): Filled => {
    const parts: string[] = [];
    if (f.name) setName(f.name);
    if (f.content) setContent(f.content);
    if (f.natureCode) setNature(f.natureCode);
    if (f.sellUnitCode) pickBaseUnit(f.sellUnitCode);
    if (f.name) parts.push([f.name, f.content].filter(Boolean).join(' '));
    if (f.sellUnitCode) parts.push(labelOf('UNIT', f.sellUnitCode));
    let bulkKey: string | null = null;
    if (f.boughtInBulk === true && f.unitsPerBulk) {
      const id = Date.now();
      bulkKey = `p${id}`;
      setBulk(true);
      setDrafts([{ id, presentationCode: f.bulkPresentationCode || 'CARTON', qty: String(f.unitsPerBulk), purchasable: true, sellable: f.bulkSalePrice != null }]);
      setPurchaseKey(bulkKey);
      setInitKey(bulkKey);
      parts.push(t('form.packagingLabel', { type: labelOf('PRESENTATION', f.bulkPresentationCode || 'CARTON'), qty: f.unitsPerBulk }));
    } else if (f.boughtInBulk === false) {
      chooseBulk(false);
    }
    if (f.purchasePrice != null) {
      // Prix d'achat du carton, sauf s'il est dit pour l'unité.
      const forBulk = bulkKey && f.purchasePriceIsForBulk !== false;
      setPurchaseKey(forBulk ? bulkKey! : 'base');
      setUnitPrice(String(f.purchasePrice));
      setQtyBought('1');
      parts.push(t('voice.buyPrice', { amount: money(f.purchasePrice) }));
    }
    const prices: Record<string, string> = {};
    if (f.unitSalePrice != null) prices.base = String(f.unitSalePrice);
    if (f.bulkSalePrice != null && bulkKey) prices[bulkKey] = String(f.bulkSalePrice);
    if (Object.keys(prices).length) {
      setSalePrices(prices);
      setPriceConfirmed(false);
    }
    if (f.unitSalePrice != null) parts.push(t('voice.sellPrice', { amount: money(f.unitSalePrice) }));
    if (f.initialQty != null) {
      setInitQty(String(f.initialQty));
      setInitKey(bulkKey && f.initialQtyIsBulk ? bulkKey : 'base');
    }
    return { summary: parts.join(', ') };
  };

  // ── Calcul en direct ──
  const value = toInt(marginValue);
  const marginOk = value != null && !(method === 'MARGIN_ON_PRICE' && value >= 100);
  const cost = useMemo(() => {
    const price = toInt(unitPrice);
    if (price == null) return null;
    return computeCost({
      unitPrice: price,
      qty: Math.max(1, toInt(qtyBought) || 1),
      qtyInBase: pkOf(purchaseKey).qtyInBase,
      charges: [toInt(fees) || 0],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitPrice, qtyBought, fees, purchaseKey, pks]);
  const suggestionFor = (p: Pk) =>
    cost && marginOk ? suggestPrice({ unitCostBase: cost.unitCostBase, qtyInBase: p.qtyInBase, method, value: value! }).price : null;

  // Prix de l'unité très au-dessus de son coût alors qu'on achète en gros :
  // le prix du carton a sans doute été saisi à la place de celui de l'unité.
  const basePrice = toInt(salePrices.base || '');
  const suspicious = !!cost && basePrice != null && pks.length > 1 && basePrice > 3 * cost.unitCostBase && cost.unitCostBase > 0;

  // ── Validation par étape ──
  const validate = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 1) {
      if (!name.trim()) e.name = t('errors.required');
      if (!nature) e.natureCode = t('form.chooseOne');
    }
    if (s === 2) {
      if (!baseUnit) e.baseUnit = t('form.chooseOne');
      if (bulk === null) e.bulk = t('form.chooseOne');
      drafts.forEach((d) => {
        const n = toInt(d.qty);
        if (n == null || n < 2) e[`pk${d.id}`] = t('errors.sameAsBase');
      });
    }
    if (s === 3 && marginValue !== '' && !marginOk) e.margin = t('errors.tooHigh');
    if (s === 3 && suspicious && !priceConfirmed) e.price = t('form.checkPrice');
    if (s === 4 && (toInt(initQty) || 0) > 0 && !cost) e.initQty = t('errors.purchaseRequired');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => {
    if (!validate(step)) return;
    setError('');
    if (step < 4) setStep(step + 1);
    else save();
  };
  const back = () => (step > 1 ? setStep(step - 1) : navigation.goBack());

  const save = async () => {
    setSaving(true);
    setError('');
    const pkPayload = drafts
      .filter((d) => d.presentationCode)
      .map((d) => ({
        key: `p${d.id}`,
        label: t('form.packagingLabel', { type: labelOf('PRESENTATION', d.presentationCode), qty: d.qty }),
        presentationCode: d.presentationCode,
        qtyInBase: toInt(d.qty),
        purchasable: d.purchasable,
        sellable: d.sellable,
      }));
    const body = {
      name: fullName,
      presentationCode: presentation || 'PIECE',
      ...(categoryId ? { categoryId } : {}),
      description: description.trim(),
      natureCode: nature,
      baseUnit: { code: baseUnit, label: baseLabel },
      packagings: pkPayload,
      ...(cost
        ? {
            purchase: {
              packagingKey: purchaseKey,
              unitPrice: toInt(unitPrice),
              qty: Math.max(1, toInt(qtyBought) || 1),
              charges: (toInt(fees) || 0) > 0 ? [{ type: 'TRANSPORT', amount: toInt(fees) }] : [],
            },
          }
        : {}),
      ...(marginOk ? { pricing: { method, value } } : {}),
      prices: pks.filter((p) => p.sellable && salePrices[p.key]).map((p) => ({ packagingKey: p.key, salePrice: toInt(salePrices[p.key]) })),
      lowStockThreshold: toInt(threshold) || 0,
      ...(initQty !== '' ? { initialStock: { packagingKey: initKey, qty: toInt(initQty) } } : {}),
    };
    try {
      const { product } = await productsApi.create(body);
      navigation.replace('ProductDetail', { id: product._id, created: true });
    } catch (e) {
      const f = fieldErrors(t, e);
      setErrors(f);
      setError(errorText(t, e));
      if (f.name || f.natureCode) setStep(1);
      else if (f.presentationCode || f['baseUnit.code']) setStep(2);
    } finally {
      setSaving(false);
    }
  };

  const titles = [
    [t('form.s1Title'), t('form.s1Sub')],
    [t('form.s2Title'), t('form.s2Sub')],
    [t('form.s3Title'), t('form.s3Sub')],
    [t('form.s4Title'), t('form.s4Sub')],
  ][step - 1];

  return (
    <Screen
      footer={
        options ? (
          <Button label={step < 4 ? t('common.next') : t('form.save')} variant={step < 4 ? 'primary' : 'lime'} onPress={next} loading={saving} />
        ) : null
      }>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <BackButton onPress={back} />
        <View style={{ flex: 1, gap: 8 }}>
          <Eyebrow>{t('form.stepOf', { n: step })}</Eyebrow>
          <Steps current={step} total={4} />
        </View>
      </View>

      <View key={step} style={{ gap: space.xl }}>
        <Reveal index={0} style={{ gap: space.sm }}>
          <Title>{titles[0]}</Title>
          <Body>{titles[1]}</Body>
        </Reveal>

        {loadError ? (
          <View style={{ gap: space.md }}>
            <Banner text={loadError} />
            <Button variant="secondary" label={t('common.retry')} onPress={load} />
          </View>
        ) : null}
        {error ? <Banner text={error} /> : null}
        {!options && !loadError ? (
          <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
            <ActivityIndicator color={colors.violet} size="large" />
            <Body style={{ textAlign: 'center' }}>{t('common.slowServer')}</Body>
          </View>
        ) : null}

        {options && step === 1 ? (
          <>
            <VoiceAssist kind="product" onResult={fromVoice} />
            <Reveal index={1}>
              <Field label={t('form.name')} value={name} onChangeText={setName} placeholder={t('form.namePlaceholder')} error={errors.name} autoCapitalize="sentences" />
            </Reveal>
            <Reveal index={2}>
              <Field
                label={`${t('form.content')} (${t('common.optional')})`}
                hint={content.trim() && name.trim() ? t('form.contentPreview', { name: fullName }) : t('form.contentHint')}
                value={content}
                onChangeText={setContent}
                placeholder={t('form.contentPlaceholder')}
              />
            </Reveal>
            <Reveal index={2}>
              <OptionPicker
                label={t('form.category')}
                options={[{ code: '', label: t('form.categoryNone') }, ...categories.map((c) => ({ code: c._id, label: c.name }))]}
                value={categoryId || ''}
                onChange={(c) => setCategoryId(c || null)}
                onCreate={addCategory}
                otherLabel={t('form.categoryNew')}
              />
            </Reveal>
            <Reveal index={4}>
              <OptionPicker label={t('form.nature')} options={opts('NATURE')} value={nature} onChange={setNature} onCreate={addOption('NATURE')} error={errors.natureCode} />
            </Reveal>
            <Reveal index={5}>
              <Field
                label={`${t('form.description')} (${t('common.optional')})`}
                value={description}
                onChangeText={setDescription}
                placeholder={t('form.descriptionPlaceholder')}
                multiline
              />
            </Reveal>
          </>
        ) : null}

        {options && step === 2 ? (
          <>
            <Reveal index={1}>
              <OptionPicker
                label={t('form.soldAs')}
                hint={t('form.soldAsHint')}
                options={opts('UNIT')}
                value={baseUnit}
                onChange={pickBaseUnit}
                onCreate={addOption('UNIT')}
                error={errors.baseUnit}
              />
            </Reveal>
            {baseUnit ? (
              <Reveal index={2} style={{ gap: space.md }}>
                <Label>{t('form.buyHow')}</Label>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  <Chip label={t('form.buyUnit', { unit: baseLabel })} selected={bulk === false} onPress={() => chooseBulk(false)} />
                  <Chip label={t('form.buyBulk')} selected={bulk === true} onPress={() => chooseBulk(true)} />
                </View>
                {errors.bulk ? <Text style={[{ fontSize: 12, color: colors.dangerInk }, font.bold]}>{errors.bulk}</Text> : null}
                {drafts.map((d) => (
                  <Card key={d.id}>
                    <OptionPicker
                      label={t('form.packagingType')}
                      options={opts('PRESENTATION').filter((o) => o.code !== presentation)}
                      value={d.presentationCode}
                      onChange={(c) => updateDraft(d.id, { presentationCode: c })}
                      onCreate={addOption('PRESENTATION')}
                    />
                    <NumberField
                      label={t('form.packagingQtyQ', { unit: baseLabel, type: labelOf('PRESENTATION', d.presentationCode).toLowerCase() })}
                      value={d.qty}
                      onChange={(v) => updateDraft(d.id, { qty: v })}
                      placeholder={t('form.packagingQtyPlaceholder')}
                      error={errors[`pk${d.id}`]}
                    />
                    {toInt(d.qty) && toInt(d.qty)! >= 2 ? (
                      <Text style={[{ fontSize: 13, color: colors.violet }, font.bold]}>
                        {t('form.packagingMeans', { type: labelOf('PRESENTATION', d.presentationCode), qty: d.qty, unit: baseLabel })}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, alignItems: 'center' }}>
                      <Toggle label={t('form.alsoSold')} value={d.sellable} onChange={(v) => updateDraft(d.id, { sellable: v })} />
                      <Pressable onPress={() => removeDraft(d.id)} hitSlop={8} style={{ marginStart: 'auto' }}>
                        <Text style={[{ color: colors.dangerInk, fontSize: 14 }, font.bold]}>{t('form.remove')}</Text>
                      </Pressable>
                    </View>
                  </Card>
                ))}
                {bulk ? <Button variant="ghost" label={t('form.addPackaging')} onPress={addDraft} /> : null}
              </Reveal>
            ) : null}
          </>
        ) : null}

        {options && step === 3 ? (
          <>
            <Reveal index={1} style={{ gap: space.md }}>
              {pks.length > 1 ? (
                <View style={{ gap: space.sm }}>
                  <Label>{t('form.boughtAs')}</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {pks
                      .filter((p) => p.purchasable)
                      .map((p) => (
                        <Chip key={p.key} label={p.label} selected={purchaseKey === p.key} onPress={() => setPurchaseKey(p.key)} />
                      ))}
                  </View>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <View style={{ flex: 2 }}>
                  <NumberField label={t('form.unitPrice', { pk: pkOf(purchaseKey).label })} value={unitPrice} onChange={setUnitPrice} placeholder={t('form.unitPricePlaceholder')} />
                </View>
                <View style={{ flex: 1 }}>
                  <NumberField label={t('form.qtyBought')} value={qtyBought} onChange={setQtyBought} placeholder="1" />
                </View>
              </View>
            </Reveal>

            <Reveal index={2}>
              <NumberField label={t('form.purchaseFees')} hint={t('form.purchaseFeesHint')} value={fees} onChange={setFees} placeholder="0" />
            </Reveal>

            <Reveal index={3}>
              <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
                <Text style={[{ color: colors.onInkMuted, fontSize: 13 }, font.semibold]}>{t('form.costTitle')}</Text>
                {cost ? (
                  <>
                    <Text style={[{ color: '#fff', fontSize: 34, letterSpacing: -0.6 }, font.heavy]}>
                      {money(cost.unitCostBase)} <Text style={[{ fontSize: 15, color: colors.onInkMuted }, font.semibold]}>{t('form.costPer', { unit: baseLabel })}</Text>
                    </Text>
                    <Text style={[{ color: colors.onInkMuted, fontSize: 13 }, font.medium]}>
                      {t('form.costDetail', { total: money(cost.total), qty: fmtQty(cost.qtyBase), unit: baseLabel })}
                    </Text>
                  </>
                ) : (
                  <Text style={[{ color: '#E4DEF7', fontSize: 14, lineHeight: 20 }, font.medium]}>{t('form.needCost')}</Text>
                )}
              </Card>
            </Reveal>

            <Reveal index={4} style={{ gap: space.md }}>
              <Label hint={t(`form.hint_${method}`, { unit: baseLabel })}>{t('form.method')}</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {METHODS.map((m) => (
                  <Chip key={m} label={t(`form.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
                ))}
              </View>
              <NumberField
                label={method === 'FIXED_PROFIT' ? t('form.valueAmount', { unit: baseLabel }) : t('form.valuePct')}
                value={marginValue}
                onChange={setMarginValue}
                placeholder={method === 'FIXED_PROFIT' ? t('form.amountPlaceholder') : t('form.valuePlaceholder')}
                error={errors.margin}
              />
            </Reveal>

            {pks
              .filter((p) => p.sellable)
              .map((p, i) => {
                const sug = suggestionFor(p);
                const chosen = toInt(salePrices[p.key] || '');
                const info = cost && chosen != null ? describePrice(cost.unitCostBase * p.qtyInBase, chosen) : null;
                return (
                  <Reveal key={p.key} index={5 + i}>
                    <Card>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={[{ fontSize: 17, color: colors.ink, flex: 1 }, font.heavy]}>{t('form.salePriceOf', { pk: p.label })}</Text>
                        {cost ? <Text style={[{ fontSize: 13, color: colors.muted2 }, font.semibold]}>{`${t('detail.cost')} ${money(cost.unitCostBase * p.qtyInBase)}`}</Text> : null}
                      </View>
                      {sug != null ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.lilac, borderRadius: 16, padding: space.md }}>
                          <View>
                            <Text style={[{ fontSize: 12, color: colors.muted2 }, font.semibold]}>{t('form.suggested')}</Text>
                            <Text style={[{ fontSize: 22, color: colors.violet }, font.heavy]}>{money(sug)}</Text>
                          </View>
                          <Button label={t('form.accept')} variant="primary" onPress={() => setSalePrices((s) => ({ ...s, [p.key]: String(sug) }))} style={{ minWidth: 120 }} />
                        </View>
                      ) : null}
                      <NumberField
                        label={t('form.yourPrice')}
                        value={salePrices[p.key] || ''}
                        onChange={(v) => {
                          setSalePrices((s) => ({ ...s, [p.key]: v }));
                          if (p.key === 'base') setPriceConfirmed(false);
                        }}
                        placeholder={sug != null ? String(sug) : '0'}
                      />
                      {p.key === 'base' && suspicious ? (
                        <View style={{ gap: space.sm, backgroundColor: colors.warnBg, borderRadius: 16, padding: space.md }}>
                          <Text style={[{ fontSize: 14, color: colors.warnInk, lineHeight: 20 }, font.bold]}>
                            {t('form.suspicious', { price: money(basePrice!), unit: baseLabel, cost: money(cost!.unitCostBase), pk: pkOf(purchaseKey).label })}
                          </Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                            {sug != null ? <Chip label={t('form.useSuggested', { price: money(sug) })} onPress={() => setSalePrices((s) => ({ ...s, base: String(sug) }))} /> : null}
                            <Chip label={t('form.priceIsRight')} selected={priceConfirmed} onPress={() => setPriceConfirmed(true)} />
                          </View>
                          {errors.price && !priceConfirmed ? <Text style={[{ fontSize: 12, color: colors.dangerInk }, font.bold]}>{errors.price}</Text> : null}
                        </View>
                      ) : null}
                      {info ? (
                        info.belowCost ? (
                          <Banner tone="warn" text={t('form.belowCost')} />
                        ) : (
                          <Text style={[{ fontSize: 13, color: colors.successInk }, font.bold]}>
                            {`${t('form.margin')} ${money(info.margin)} · ${pct(info.markupRate)} ${t('form.rate')}`}
                          </Text>
                        )
                      ) : null}
                    </Card>
                  </Reveal>
                );
              })}
          </>
        ) : null}

        {options && step === 4 ? (
          <>
            <Reveal index={1} style={{ gap: space.md }}>
              {pks.length > 1 ? (
                <View style={{ gap: space.sm }}>
                  <Label>{t('form.countedIn')}</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {pks.map((p) => (
                      <Chip key={p.key} label={p.label} selected={initKey === p.key} onPress={() => setInitKey(p.key)} />
                    ))}
                  </View>
                </View>
              ) : null}
              <NumberField
                label={t('form.initialQty')}
                value={initQty}
                onChange={setInitQty}
                placeholder={t('form.initialPlaceholder')}
                error={errors.initQty}
                hint={
                  toInt(initQty) != null && pkOf(initKey).qtyInBase > 1
                    ? t('form.equals', { qty: fmtQty(toInt(initQty)! * pkOf(initKey).qtyInBase), unit: baseLabel })
                    : undefined
                }
              />
              {!cost && (toInt(initQty) || 0) > 0 ? <Banner tone="warn" text={t('form.needPurchase')} /> : null}
            </Reveal>
            <Reveal index={2}>
              <NumberField
                label={t('form.threshold')}
                value={threshold}
                onChange={setThreshold}
                placeholder={t('form.thresholdPlaceholder')}
                hint={t('form.thresholdHint', { unit: baseLabel })}
              />
            </Reveal>
            <Reveal index={3}>
              <Card>
                <Eyebrow>{t('form.summary')}</Eyebrow>
                <Text style={[{ fontSize: 18, color: colors.ink }, font.heavy]}>{name}</Text>
                <Row label={t('form.baseUnit')} value={baseLabel} />
                {cost ? <Row label={t('form.costTitle')} value={money(cost.unitCostBase)} strong /> : null}
                {pks
                  .filter((p) => p.sellable && salePrices[p.key])
                  .map((p) => (
                    <Row key={p.key} label={`${t('detail.price')} · ${p.label}`} value={money(toInt(salePrices[p.key]))} />
                  ))}
                {toInt(initQty) != null ? (
                  <Row label={t('detail.stock')} value={`${fmtQty(toInt(initQty)! * pkOf(initKey).qtyInBase)} × ${baseLabel}`} />
                ) : (
                  <Row label={t('detail.stock')} value={t('form.noInitial')} />
                )}
              </Card>
            </Reveal>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
