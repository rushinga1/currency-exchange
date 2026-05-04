const { createApp, ref, reactive, computed, onMounted, watch } = Vue;

createApp({
    setup() {
        // --- State ---
        const isDark = ref(true);
        const isFetching = ref(false);
        const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD'];
        
        // Initial rates (fallback/mock)
        const rates = reactive({
            USD: 1,
            EUR: 0.92,
            GBP: 0.79,
            JPY: 151.6,
            CAD: 1.35
        });

        // Track trends (percentage change)
        const trends = reactive({
            USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0
        });

        // Portfolio state from localStorage or default
        const portfolio = reactive(JSON.parse(localStorage.getItem('portfolio')) || {
            balance: 10000, // Total value in USD
            pnl: 0,         // Profit/Loss relative to initial $10k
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

        // Dynamic fee for the current trade
        const currentFee = computed(() => {
            // Seed the random with the amount to keep it stable while typing, 
            // but unique per "potential" transaction
            const seed = (trade.amount || 0) + trade.from.charCodeAt(0) + trade.to.charCodeAt(0);
            const random = (Math.abs(Math.sin(seed)) * 1000) % 1;
            return (random * (0.02 - 0.005) + 0.005);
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
            return trade.amount > 0 && trade.amount <= (portfolio.holdings[trade.from] || 0) && trade.from !== trade.to;
        });

        // --- Methods ---
        const fetchRates = async () => {
            isFetching.value = true;
            try {
                const res = await fetch('https://api.frankfurter.app/latest?from=USD');
                if (!res.ok) throw new Error('API unstable');
                const data = await res.json();
                
                currencies.forEach(cur => {
                    if (data.rates[cur] && cur !== 'USD') {
                        const oldRate = rates[cur];
                        rates[cur] = data.rates[cur];
                        trends[cur] = (rates[cur] - oldRate) / oldRate;
                    }
                });
                updatePNL();
            } catch (err) {
                console.warn("Live API unavailable, using simulation logic");
                triggerFluctuation(false); // Silent fluctuation if API fails
            } finally {
                setTimeout(() => isFetching.value = false, 800);
            }
        };

        const triggerFluctuation = (withAlert = true) => {
            currencies.forEach(cur => {
                if (cur === 'USD') return;
                const change = (Math.random() * 0.1) - 0.05; // ±5%
                const oldRate = rates[cur];
                rates[cur] = rates[cur] * (1 + change);
                trends[cur] = (rates[cur] - oldRate) / oldRate;
            });
            updatePNL();
            if (withAlert) {
                showAlert('Market Volatility', 'Central banks have adjusted rates! Market conditions have shifted by ±5%.', 'warning');
            }
        };

        const executeTrade = () => {
            if (!canTrade.value) return;

            const fee = feeAmount.value;
            const result = previewResult.value;

            // Update Holdings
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
                fee: fee,
                feePercent: currentFee.value
            };

            history.value.unshift(log);
            
            if (currentFee.value > 0.015) {
                showAlert('High Service Fee', `This transaction incurred a higher-than-average fee of ${formatPercent(currentFee.value)}.`, 'warning');
            }

            updatePNL();
            saveData();
            
            trade.amount = null;
        };

        const updatePNL = () => {
            let totalUSD = 0;
            for (const [cur, amount] of Object.entries(portfolio.holdings)) {
                totalUSD += amount / rates[cur];
            }
            portfolio.balance = totalUSD;
            portfolio.pnl = portfolio.balance - 10000;
        };

        const resetPortfolio = () => {
            if (confirm("Reset simulation? This will restore your $10,000 USD balance and clear history.")) {
                Object.assign(portfolio, {
                    balance: 10000,
                    pnl: 0,
                    holdings: { USD: 10000, EUR: 0, GBP: 0, JPY: 0, CAD: 0 }
                });
                history.value = [];
                saveData();
                showAlert('Portfolio Reset', 'Your simulation has been reset to initial conditions.', 'info');
            }
        };

        const toggleTheme = () => {
            isDark.value = !isDark.value;
            applyTheme();
        };

        const applyTheme = () => {
            document.body.className = isDark.value ? 'dark-theme' : 'light-theme';
            localStorage.setItem('theme', isDark.value ? 'dark' : 'light');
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
        const formatTime = (ts) => {
            const date = new Date(ts);
            return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        };
        const getFlag = (cur) => {
            const flags = { USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', CAD: '🇨🇦' };
            return flags[cur] || '🏳️';
        };
        const getTrendClass = (cur) => trends[cur] >= 0 ? 'pos' : 'neg';
        const getTrendSymbol = (cur) => trends[cur] >= 0 ? '▴' : '▾';

        // --- Lifecycle ---
        onMounted(() => {
            const savedTheme = localStorage.getItem('theme');
            isDark.value = savedTheme !== 'light';
            applyTheme();
            
            fetchRates();
            updatePNL();
        });

        // Keep icons updated when history changes
        watch(history, () => {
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
