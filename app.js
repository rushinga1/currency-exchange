const { createApp, ref, reactive, computed, onMounted, watch } = Vue;

createApp({
    setup() {
        // --- State ---
        const isDark = ref(true);
        const isFetching = ref(false);
        const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD'];
        const rates = reactive({
            USD: 1,
            EUR: 0.92,
            GBP: 0.79,
            JPY: 151.6,
            CAD: 1.35
        });
        const baseRates = { ...rates }; // To calculate P/L relative to initial
        const trends = reactive({
            USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0
        });

        const portfolio = reactive(JSON.parse(localStorage.getItem('portfolio')) || {
            balance: 10000,
            pnl: 0,
            holdings: { USD: 10000, EUR: 0, GBP: 0, JPY: 0, CAD: 0 }
        });

        const history = ref(JSON.parse(localStorage.getItem('history')) || []);
        
        const trade = reactive({
            from: 'USD',
            to: 'EUR',
            amount: null
        });

        const alert = ref(null);

        // --- Computed ---
        const filteredRates = computed(() => {
            const res = {};
            currencies.forEach(c => res[c] = rates[c]);
            return res;
        });

        const currentFee = computed(() => {
            // Random fee between 0.5% and 2%
            // In a real app, this might be fixed or dynamic based on market
            // For the task, we generate it per session or per trade.
            // Let's generate a "session fee" that refreshes slightly.
            return (Math.random() * (0.02 - 0.005) + 0.005);
        });

        const previewResult = computed(() => {
            if (!trade.amount || trade.amount <= 0) return 0;
            const rateFrom = rates[trade.from];
            const rateTo = rates[trade.to];
            const amountInUSD = trade.amount / rateFrom;
            const resultRaw = amountInUSD * rateTo;
            const fee = resultRaw * currentFee.value;
            return resultRaw - fee;
        });

        const feeAmount = computed(() => {
            if (!trade.amount || trade.amount <= 0) return 0;
            return trade.amount * currentFee.value;
        });

        const canTrade = computed(() => {
            return trade.amount > 0 && trade.amount <= (portfolio.holdings[trade.from] || 0);
        });

        // --- Methods ---
        const fetchRates = async () => {
            isFetching.value = true;
            try {
                // Using Frankfurter API (Free, no key required)
                const res = await fetch('https://api.frankfurter.app/latest?from=USD');
                const data = await res.json();
                
                Object.keys(data.rates).forEach(cur => {
                    if (currencies.includes(cur)) {
                        const oldRate = rates[cur];
                        rates[cur] = data.rates[cur];
                        trends[cur] = (rates[cur] - oldRate) / oldRate;
                    }
                });
                updatePNL();
            } catch (err) {
                console.error("Failed to fetch live rates, using mock data", err);
                // Mock fluctuation if API fails
                triggerFluctuation();
            } finally {
                setTimeout(() => isFetching.value = false, 800);
            }
        };

        const triggerFluctuation = () => {
            currencies.forEach(cur => {
                if (cur === 'USD') return;
                const change = (Math.random() * 0.1) - 0.05; // ±5%
                const oldRate = rates[cur];
                rates[cur] = rates[cur] * (1 + change);
                trends[cur] = (rates[cur] - oldRate) / oldRate;
            });
            updatePNL();
            showAlert('Market Alert', 'Significant market volatility detected! Rates have shifted.', 'warning');
        };

        const executeTrade = () => {
            if (!canTrade.value) return;

            const fee = feeAmount.value;
            const result = previewResult.value;

            // Update Portfolio
            portfolio.holdings[trade.from] -= trade.amount;
            portfolio.holdings[trade.to] += result;
            
            // Log Transaction
            const log = {
                id: Date.now(),
                timestamp: new Date().toISOString(),
                from: trade.from,
                to: trade.to,
                amount: trade.amount,
                result: result,
                fee: fee
            };

            history.value.unshift(log);
            
            if (currentFee.value > 0.015) {
                showAlert('High Service Fee', `Note: This transaction incurred a ${formatPercent(currentFee.value)} service fee.`, 'warning');
            }

            // Sync balance (simplified to USD value)
            updateBalance();
            saveData();
            
            trade.amount = null;
        };

        const updateBalance = () => {
            let totalUSD = 0;
            for (const [cur, amount] of Object.entries(portfolio.holdings)) {
                totalUSD += amount / rates[cur];
            }
            portfolio.balance = totalUSD;
        };

        const updatePNL = () => {
            // Profit/Loss based on current market value of holdings vs initial 10k
            updateBalance();
            portfolio.pnl = portfolio.balance - 10000;
        };

        const resetPortfolio = () => {
            if (confirm("Are you sure you want to reset your portfolio? This will clear all history.")) {
                portfolio.balance = 10000;
                portfolio.pnl = 0;
                portfolio.holdings = { USD: 10000, EUR: 0, GBP: 0, JPY: 0, CAD: 0 };
                history.value = [];
                saveData();
                location.reload();
            }
        };

        const toggleTheme = () => {
            isDark.value = !isDark.value;
            document.body.className = isDark.value ? 'dark-theme' : 'light-theme';
            localStorage.setItem('theme', isDark.value ? 'dark' : 'light');
            // Re-init icons
            setTimeout(() => lucide.createIcons(), 0);
        };

        const showAlert = (title, message, type = 'info') => {
            alert.value = { title, message, type };
        };

        const saveData = () => {
            localStorage.setItem('portfolio', JSON.stringify(portfolio));
            localStorage.setItem('history', JSON.stringify(history.value));
        };

        // --- Helpers ---
        const formatNumber = (val) => Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
        const formatCurrency = (val, cur) => {
            return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(val);
        };
        const formatPercent = (val) => (val * 100).toFixed(2) + '%';
        const formatTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const getFlag = (cur) => {
            const flags = { USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', CAD: '🇨🇦' };
            return flags[cur] || '🏳️';
        };
        const getTrendClass = (cur) => trends[cur] >= 0 ? 'pos' : 'neg';
        const getTrendSymbol = (cur) => trends[cur] >= 0 ? '▴' : '▾';

        // --- Lifecycle ---
        onMounted(() => {
            // Init theme
            const savedTheme = localStorage.getItem('theme');
            if (savedTheme === 'light') toggleTheme();
            
            lucide.createIcons();
            fetchRates();
            updatePNL();
        });

        // Watch for changes to icons
        watch([isDark, history], () => {
            setTimeout(() => lucide.createIcons(), 0);
        }, { deep: true });

        return {
            isDark, isFetching, currencies, rates, filteredRates, trends,
            portfolio, history, trade, alert,
            currentFee, previewResult, feeAmount, canTrade,
            fetchRates, triggerFluctuation, executeTrade, resetPortfolio, toggleTheme,
            formatNumber, formatCurrency, formatPercent, formatTime, getFlag, getTrendClass, getTrendSymbol
        };
    }
}).mount('#app');
