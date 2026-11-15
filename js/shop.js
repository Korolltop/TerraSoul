(function () {
    let currentRoot = null;

    // ⚠️ ВСТАВЬ СЮДА ССЫЛКУ ИЗ GOOGLE APPS SCRIPT (Шаг 2 твоей инструкции)
    const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwSEqpTt1_Uh9320sMxLiLaUrnZnLZloJbT2k7tjVrzVFni072Eu308TrgrSnpFhixP/exec';

    const renderOptions = (container, items, currentId, type) => {
        if (!container) return;
        container.innerHTML = items.map((item) => {
            const active = item.id === currentId ? ' is-selected' : '';
            const swatch = item.color
                ? `<span class="swatch" style="background:${item.color}"></span>`
                : '';
            const extra = item.surcharge ? `+${window.TerraPricing.format(item.surcharge)}` : 'бесплатно';
            const note = item.note ? `<span class="opt__note">${item.note}</span>` : '';
            return `
                <label class="opt${active}" data-type="${type}" data-id="${item.id}">
                    <input type="radio" name="${type}" value="${item.id}" ${item.id === currentId ? 'checked' : ''}>
                    <span class="opt__body">
                        <span class="opt__head">
                            ${swatch}
                            <span class="opt__label">${item.label}</span>
                        </span>
                        ${note}
                        <span class="opt__price">${extra}</span>
                    </span>
                </label>
            `;
        }).join('');
    };

    const updateSummary = (photo, order) => {
        const shop = currentRoot.querySelector('[data-shop]');
        if (!shop) return;
        
        const size = window.TerraPricing.getSize(order.sizeId);
        const paper = window.TerraPricing.getPaper(order.paperId);
        const frame = window.TerraPricing.getFrame(order.frameId);
        const calc = window.TerraPricing.calc(photo, order.sizeId, order.paperId, order.frameId);

        shop.querySelector('[data-summary-size]').textContent = size.label;
        shop.querySelector('[data-summary-paper]').textContent = paper.label;
        shop.querySelector('[data-summary-frame]').textContent = frame.label;

        shop.querySelector('[data-summary-size-price]').textContent  = window.TerraPricing.format(calc.size);
        shop.querySelector('[data-summary-paper-price]').textContent = paper.surcharge ? `+${window.TerraPricing.format(paper.surcharge)}` : '—';
        shop.querySelector('[data-summary-frame-price]').textContent = frame.surcharge ? `+${window.TerraPricing.format(frame.surcharge)}` : '—';

        const deliveryEl = shop.querySelector('[data-summary-delivery]');
        deliveryEl.textContent = calc.delivery === 0
            ? 'Бесплатно'
            : window.TerraPricing.format(calc.delivery);
        deliveryEl.classList.toggle('is-free', calc.delivery === 0);

        shop.querySelector('[data-summary-total]').textContent = window.TerraPricing.format(calc.total);
    };

    const refresh = (animateEmpty = false) => {
        if (!currentRoot) return;
        const order = window.TerraCart.get();
        const photo = window.TerraPricing.getPhoto(order.photoId);
        const empty = currentRoot.querySelector('[data-shop-empty]');
        const shop = currentRoot.querySelector('[data-shop]');

        if (!empty || !shop) return;

        if (!photo) {
            // Заказа нет
            shop.hidden = true;
            empty.hidden = false;
            
            if (animateEmpty) {
                empty.classList.remove('is-appearing');
                void empty.offsetWidth; // сброс анимации
                empty.classList.add('is-appearing');
            }
            return;
        }

        // Заказ есть
        empty.hidden = true;
        shop.hidden = false;
        shop.classList.remove('is-leaving'); // на всякий случай

        const img = shop.querySelector('.shop__photo');
        img.src = `images/thumbs/${photo.file}`;
        img.alt = photo.title;
        shop.querySelector('.shop__photo-title').textContent = photo.title;
        shop.querySelector('.shop__photo-meta').textContent =
            `${photo.width}×${photo.height} px · ${photo.size}`;

        renderOptions(shop.querySelector('[data-options="size"]'),  window.TERRA_SIZES,  order.sizeId,  'size');
        renderOptions(shop.querySelector('[data-options="paper"]'), window.TERRA_PAPERS, order.paperId, 'paper');
        renderOptions(shop.querySelector('[data-options="frame"]'), window.TERRA_FRAMES, order.frameId, 'frame');

        updateSummary(photo, order);
    };

    // 🔹 Собираем строку товаров строго по формату для 1С:
    // АРТИКУЛ[Размер: X, Материал: Y]:КОЛИЧЕСТВО
    // Так как в корзине одна картина (фото) — формируем одну позицию с qty: 1
    const buildItemsString = (photo, order) => {
        const size  = window.TerraPricing.getSize(order.sizeId);
        const paper = window.TerraPricing.getPaper(order.paperId);
        const frame = window.TerraPricing.getFrame(order.frameId);

        // Артикул берём из photo.sku (если его нет — формируем из id файла без расширения)
        const sku = photo.sku || (photo.file ? photo.file.replace(/\.[^.]+$/, '') : photo.title);

        // Собираем характеристики
        const props = [];
        props.push(`Размер: ${size.label}`);
        props.push(`Материал: ${paper.label}`);
        if (frame && frame.label) {
            props.push(`Оформление: ${frame.label}`);
        }

        return `${sku}[${props.join(', ')}]:1`;
    };

    // 🔹 Отправка заказа в Google Таблицу
    const sendOrderToGoogle = async (payload) => {
        const response = await fetch(GOOGLE_SCRIPT_URL, {
            method: 'POST',
            // ВАЖНО: text/plain чтобы не было CORS preflight (Google Apps Script это поддерживает)
            headers: {
                'Content-Type': 'text/plain;charset=utf-8'
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return response.json().catch(() => ({}));
    };

    const bind = (root) => {
        currentRoot = root;
        if (!root) return;

        root.addEventListener('change', (e) => {
            const input = e.target.closest('input[type="radio"]');
            if (!input) return;
            const type = input.name;
            const value = input.value;
            const patch = {};
            if (type === 'size')  patch.sizeId  = value;
            if (type === 'paper') patch.paperId = value;
            if (type === 'frame') patch.frameId = value;
            window.TerraCart.update(patch);
            refresh();
        });

        const checkoutBtn = root.querySelector('[data-shop-checkout]');
        if (checkoutBtn) {
            checkoutBtn.addEventListener('click', async () => {
                const order = window.TerraCart.get();
                const photo = window.TerraPricing.getPhoto(order.photoId);
                if (!photo) return;

                // 1. Запрашиваем данные клиента
                const clientName  = (prompt('Ваше имя:')  || '').trim();
                if (!clientName) {
                    alert('Укажите имя — без него мы не сможем оформить заказ.');
                    return;
                }

                const clientPhone = (prompt('Ваш телефон для связи:') || '').trim();
                if (!clientPhone) {
                    alert('Укажите телефон — без него мы не сможем связаться по заказу.');
                    return;
                }

                // 2. Собираем payload
                const payload = {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, // Уникальный ID
                    client: clientName,
                    phone: clientPhone,
                    items: buildItemsString(photo, order)
                };

                // 3. Блокируем кнопку и отправляем
                const originalText = checkoutBtn.textContent;
                checkoutBtn.disabled = true;
                checkoutBtn.textContent = 'Отправка...';

                try {
                    await sendOrderToGoogle(payload);

                    // Успех
                    alert(
                        `Заказ оформлен!\n\n«${photo.title}»\n` +
                        `${window.TerraPricing.getSize(order.sizeId).label}, ` +
                        `${window.TerraPricing.getPaper(order.paperId).label}, ` +
                        `${window.TerraPricing.getFrame(order.frameId).label}\n` +
                        `Итого: ${window.TerraPricing.format(window.TerraPricing.calc(photo, order.sizeId, order.paperId, order.frameId).total)}\n\n` +
                        `Мы свяжемся с вами по телефону ${clientPhone}.`
                    );

                    // Очищаем корзину
                    const shop = root.querySelector('[data-shop]');
                    if (shop) {
                        shop.classList.add('is-leaving');
                        shop.style.pointerEvents = 'none';
                        setTimeout(() => {
                            window.TerraCart.clear();
                            refresh(true);
                            shop.classList.remove('is-leaving');
                            shop.style.pointerEvents = '';
                        }, 400);
                    }
                } catch (error) {
                    console.error('Ошибка отправки заказа:', error);
                    alert(
                        'Не удалось отправить заказ. Проверьте интернет-соединение и попробуйте ещё раз.\n\n' +
                        'Если ошибка повторяется — свяжитесь с нами напрямую.'
                    );
                } finally {
                    checkoutBtn.disabled = false;
                    checkoutBtn.textContent = originalText;
                }
            });
        }

        const clearBtn = root.querySelector('[data-shop-clear]');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                const shop = root.querySelector('[data-shop]');
                if (!shop || shop.hidden) return;

                // 1. Анимация ухода
                shop.classList.add('is-leaving');
                shop.style.pointerEvents = 'none';

                setTimeout(() => {
                    // 2. Очистка
                    window.TerraCart.clear();
                    
                    // 3. Обновление DOM с анимацией пустоты
                    refresh(true);
                    
                    // 4. Сброс стилей
                    shop.classList.remove('is-leaving');
                    shop.style.pointerEvents = '';
                }, 400);
            });
        }

        // Первичная отрисовка
        refresh();
    };

    window.addEventListener('terrasoul:order-changed', () => refresh());

    document.addEventListener('DOMContentLoaded', () => {
        const app = document.getElementById('app');
        if (!app) return;
        
        // Следим за переключением страниц
        new MutationObserver(() => {
            const root = app.querySelector('[data-shop], [data-shop-empty]');
            if (root && root !== currentRoot) {
                // Перепривязываемся к новому DOM
                bind(app.querySelector('.page'));
            }
        }).observe(app, { childList: true, subtree: false });
    });
})();