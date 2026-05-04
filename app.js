const { createApp, ref, reactive, computed, onMounted, onUnmounted, watch } = Vue;

createApp({
    setup() {
        // --- State ---
        const isDark = ref(true);
        const isFetching = ref(false);
        const lastUpdated = ref(new Date().toLocaleTimeString());
        const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD'];
        
        const rates = reactive({
            USD: 1,
            EUR: 0.92,
            GBP: 0.79,
            JPY: 151.6,
            CAD: 1.35
        });

        const trends = reactive({
            USD: 0, EUR: 0, GBP: 0, JPY: 0, CAD: 0
        });

        const trendData = reactive({
            USD: [10, 10, 10, 10, 10],
            EUR: [8, 9, 7, 10, 9],
            GBP: [12, 10, 11, 9, 10],
            JPY: [5, 7, 10, 12, 15],
            CAD: [10, 11, 10, 9, 8]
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
        let syncInterval = null;

        // --- Computed ---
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
            if (isFetching.value) return;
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
                        
                        trendData[cur].shift();
                        trendData[cur].push(10 + (trends[cur] * 100));
                    }
                });
                lastUpdated.value = new Date().toLocaleTimeString();
                updatePNL();
            } catch (err) {
                console.warn("Live API unavailable, using simulation logic");
                triggerFluctuation(false);
            } finally {
                setTimeout(() => isFetching.value = false, 1500);
            }
        };

        const triggerFluctuation = (withAlert = true) => {
            currencies.forEach(cur => {
                if (cur === 'USD') return;
                const change = (Math.random() * 0.1) - 0.05; // ±5%
                const oldRate = rates[cur];
                rates[cur] = rates[cur] * (1 + change);
                trends[cur] = (rates[cur] - oldRate) / oldRate;
                
                trendData[cur].shift();
                trendData[cur].push(10 + (change * 100));
            });
            updatePNL();
            lastUpdated.value = new Date().toLocaleTimeString();
            if (withAlert) {
                showAlert('Market Volatility', 'Significant market activity detected across all major currency pairs.', 'warning');
            }
        };

        const swapCurrencies = () => {
            const temp = trade.from;
            trade.from = trade.to;
            trade.to = temp;
        };

        const executeTrade = () => {
            if (!canTrade.value) return;

            const fee = feeAmount.value;
            const result = previewResult.value;

            portfolio.holdings[trade.from] -= trade.amount;
            portfolio.holdings[trade.to] += result;
            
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
            if (confirm("Execute system reset? All position data and logs will be purged.")) {
                Object.assign(portfolio, {
                    balance: 10000,
                    pnl: 0,
                    holdings: { USD: 10000, EUR: 0, GBP: 0, JPY: 0, CAD: 0 }
                });
                history.value = [];
                saveData();
                showAlert('System Purge', 'Portfolio data reset to initial state.', 'info');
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

        const generateTrendPath = (cur) => {
            const points = trendData[cur];
            let d = `M 0 ${20 - points[0]}`;
            for (let i = 1; i < points.length; i++) {
                d += ` L ${(i / (points.length - 1)) * 60} ${20 - points[i]}`;
            }
            return d;
        };

        // --- Lifecycle ---
        onMounted(() => {
            const savedTheme = localStorage.getItem('theme');
            if (savedTheme) {
                isDark.value = savedTheme !== 'light';
            } else {
                isDark.value = window.matchMedia('(prefers-color-scheme: dark)').matches;
            }
            applyTheme();
            
            fetchRates();
            updatePNL();

            // Auto-polling every 60 seconds
            syncInterval = setInterval(fetchRates, 60000);
        });

        onUnmounted(() => {
            if (syncInterval) clearInterval(syncInterval);
        });

        watch(history, () => {
            setTimeout(() => lucide.createIcons(), 0);
        }, { deep: true });

        return {
            isDark, isFetching, lastUpdated, currencies, rates, filteredRates, trends,
            portfolio, history, trade, alert,
            currentFee, previewResult, feeAmount, canTrade,
            fetchRates, triggerFluctuation, executeTrade, resetPortfolio, toggleTheme, swapCurrencies,
            formatNumber, formatCurrency, formatPercent, formatTime, getFlag, getTrendClass, getTrendSymbol, generateTrendPath
        };
    }
}).mount('#app');
