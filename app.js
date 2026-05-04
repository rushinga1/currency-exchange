const { createApp, ref, reactive, computed, onMounted, onUnmounted, watch } = Vue;

createApp({
    setup() {
        // --- 1. Helper Functions (Defined First to avoid ReferenceErrors) ---
        const formatNumber = (val) => Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
        const formatCurrency = (val, cur) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(val || 0);
        const formatPercent = (val) => ((val || 0) * 100).toFixed(2) + '%';
        const formatTime = (ts) => {
            const date = ts ? new Date(ts) : new Date();
            return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
        };
        const getFlag = (cur) => ({ USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', CAD: '🇨🇦' }[cur] || '🏳️');
        
        // --- 2. State ---
        const isDark = ref(true);
        const isFetching = ref(false);
        const lastUpdated = ref(formatTime());
        const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD'];
        
        const rates = reactive({ USD: 1, EUR: 0.92, GBP: 0.79, JPY: 151.6, CAD: 1.35 });
        const trends = reactive({ USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0 });
        const trendData = reactive({ USD: [10, 10, 10, 10, 10], EUR: [8, 9, 7, 10, 9], GBP: [12, 10, 11, 9, 10], JPY: [5, 7, 10, 12, 15], CAD: [10, 11, 10, 9, 8] });

        // Helpers that depend on state
        const getTrendClass = (cur) => trends[cur] >= 0 ? 'pos' : 'neg';
        const getTrendSymbol = (cur) => trends[cur] >= 0 ? '▴' : '▾';

        // Safe LocalStorage Loading
        let savedPortfolio = { balance: 10000, pnl: 0, holdings: { USD: 10000, EUR: 0, GBP: 0, JPY: 0, CAD: 0 } };
        try {
            const local = localStorage.getItem('portfolio');
            if (local) savedPortfolio = JSON.parse(local);
        } catch (e) { console.error("Portfolio parse error", e); }
        
        const portfolio = reactive(savedPortfolio);
        const history = ref([]);
        try {
            const localHist = localStorage.getItem('history');
            if (localHist) history.value = JSON.parse(localHist);
        } catch (e) { console.error("History parse error", e); }

        const trade = reactive({ from: 'USD', to: 'EUR', amount: null });
        const alert = ref(null);
        let syncInterval = null;

        // --- 3. Computed ---
        const filteredRates = computed(() => {
            const res = {};
            currencies.forEach(c => res[c] = rates[c]);
            return res;
        });

        const currentFee = computed(() => {
            const seed = (trade.amount || 0) + trade.from.charCodeAt(0) + trade.to.charCodeAt(0);
            const random = (Math.abs(Math.sin(seed)) * 1000) % 1;
            return (random * (0.02 - 0.005) + 0.005);
        });

        const previewResult = computed(() => {
            if (!trade.amount || trade.amount <= 0) return 0;
            const amountInUSD = trade.amount / rates[trade.from];
            const resultRaw = amountInUSD * rates[trade.to];
            return resultRaw - (resultRaw * currentFee.value);
        });

        const feeAmount = computed(() => (trade.amount || 0) * currentFee.value);
        const canTrade = computed(() => trade.amount > 0 && trade.amount <= (portfolio.holdings[trade.from] || 0) && trade.from !== trade.to);

        // --- 4. Methods ---
        const updatePNL = () => {
            let totalUSD = 0;
            for (const [cur, amount] of Object.entries(portfolio.holdings)) {
                totalUSD += amount / rates[cur];
            }
            portfolio.balance = totalUSD;
            portfolio.pnl = portfolio.balance - 10000;
        };

        const fetchRates = async () => {
            if (isFetching.value) return;
            isFetching.value = true;
            try {
                const res = await fetch('https://api.frankfurter.app/latest?from=USD');
                const data = await res.json();
                currencies.forEach(cur => {
                    if (data.rates[cur] && cur !== 'USD') {
                        const oldRate = rates[cur];
                        rates[cur] = data.rates[cur];
                        trends[cur] = (rates[cur] - oldRate) / oldRate;
                        trendData[cur].shift();
                        trendData[cur].push(10 + (trends[cur] * 100));
                    }
                });
                lastUpdated.value = formatTime();
                updatePNL();
            } catch (err) { triggerFluctuation(false); }
            finally { setTimeout(() => isFetching.value = false, 1000); }
        };

        const triggerFluctuation = (withAlert = true) => {
            currencies.forEach(cur => {
                if (cur === 'USD') return;
                const change = (Math.random() * 0.1) - 0.05;
                const oldRate = rates[cur];
                rates[cur] *= (1 + change);
                trends[cur] = (rates[cur] - oldRate) / oldRate;
                trendData[cur].shift();
                trendData[cur].push(10 + (change * 100));
            });
            updatePNL();
            lastUpdated.value = formatTime();
            if (withAlert) showAlert('Market Volatility', 'Significant market activity detected.', 'warning');
        };

        const executeTrade = () => {
            if (!canTrade.value) return;
            const result = previewResult.value;
            portfolio.holdings[trade.from] -= trade.amount;
            portfolio.holdings[trade.to] += result;
            history.value.unshift({
                id: Date.now(), timestamp: new Date().toISOString(), from: trade.from, to: trade.to,
                amount: trade.amount, result: result, fee: feeAmount.value, feePercent: currentFee.value
            });
            updatePNL();
            localStorage.setItem('portfolio', JSON.stringify(portfolio));
            localStorage.setItem('history', JSON.stringify(history.value));
            trade.amount = null;
        };

        const showAlert = (title, message, type = 'info') => { alert.value = { title, message, type }; };
        const swapCurrencies = () => { const temp = trade.from; trade.from = trade.to; trade.to = temp; };
        const toggleTheme = () => {
            isDark.value = !isDark.value;
            document.body.className = isDark.value ? 'dark-theme' : 'light-theme';
            localStorage.setItem('theme', isDark.value ? 'dark' : 'light');
            setTimeout(() => lucide.createIcons(), 0);
        };

        const generateTrendPath = (cur) => {
            const points = trendData[cur];
            let d = `M 0 ${20 - points[0]}`;
            for (let i = 1; i < points.length; i++) d += ` L ${(i / (points.length - 1)) * 60} ${20 - points[i]}`;
            return d;
        };

        onMounted(() => {
            const saved = localStorage.getItem('theme');
            isDark.value = saved ? saved !== 'light' : window.matchMedia('(prefers-color-scheme: dark)').matches;
            document.body.className = isDark.value ? 'dark-theme' : 'light-theme';
            fetchRates();
            syncInterval = setInterval(fetchRates, 60000);
            setTimeout(() => {
                if (typeof lucide !== 'undefined') lucide.createIcons();
            }, 100);
        });

        onUnmounted(() => clearInterval(syncInterval));

        watch(history, () => {
            setTimeout(() => {
                if (typeof lucide !== 'undefined') lucide.createIcons();
            }, 0);
        }, { deep: true });

        return {
            isDark, isFetching, lastUpdated, currencies, rates, filteredRates, trends,
            portfolio, history, trade, alert, currentFee, previewResult, feeAmount, canTrade,
            fetchRates, triggerFluctuation, executeTrade, toggleTheme, swapCurrencies,
            formatNumber, formatCurrency, formatPercent, formatTime, getFlag, getTrendClass, getTrendSymbol, generateTrendPath
        };
    }
}).mount('#app');
