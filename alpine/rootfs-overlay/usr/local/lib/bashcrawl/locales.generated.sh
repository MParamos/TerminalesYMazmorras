#!/bin/bash
# ARCHIVO GENERADO AUTOMÁTICAMENTE — NO EDITAR A MANO.
# Fuente única de verdad: shared/gameManifest.ts
# Regenerar con: bun run generate:locales

bashcrawl_resolve_lang_names() {
    local _in_lang="${1:-es}"
    local _out_lang="$2"
    local _out_game_dir="$3"
    local _out_entrada="$4"
    case "$_in_lang" in
        en)
            printf -v "$_out_lang" '%s' 'en'
            printf -v "$_out_game_dir" '%s' 'dungeons and terminals'
            printf -v "$_out_entrada" '%s' 'entrance'
            ;;
        fr)
            printf -v "$_out_lang" '%s' 'fr'
            printf -v "$_out_game_dir" '%s' 'donjons et terminaux'
            printf -v "$_out_entrada" '%s' 'entree'
            ;;
        *)
            printf -v "$_out_lang" '%s' 'es'
            printf -v "$_out_game_dir" '%s' 'terminales y mazmorras'
            printf -v "$_out_entrada" '%s' 'entrada'
            ;;
    esac
}

bashcrawl_clean_all_game_dirs() {
    local home_dir="$1"
    /bin/rm -rf \
        "$home_dir/"'terminales y mazmorras' \
        "$home_dir/"'dungeons and terminals' \
        "$home_dir/"'terminals and dungeons' \
        "$home_dir/"'donjons et terminaux' \
        "$home_dir/"'terminaux et donjons'
}

bashcrawl_detect_unpacked_entrada() {
    local _out_lang="$1"
    local _out_found="$2"
    local unpack_root="$3"
    if [ -d "$unpack_root/"'terminales y mazmorras/entrada' ]; then
        printf -v "$_out_lang" '%s' 'es'
        printf -v "$_out_found" '%s' "$unpack_root/"'terminales y mazmorras/entrada'
    elif [ -d "$unpack_root/"'bashcrawl/entrada' ]; then
        printf -v "$_out_lang" '%s' 'es'
        printf -v "$_out_found" '%s' "$unpack_root/"'bashcrawl/entrada'
    elif [ -d "$unpack_root/"'dungeons and terminals/entrance' ]; then
        printf -v "$_out_lang" '%s' 'en'
        printf -v "$_out_found" '%s' "$unpack_root/"'dungeons and terminals/entrance'
    elif [ -d "$unpack_root/"'terminals and dungeons/entrance' ]; then
        printf -v "$_out_lang" '%s' 'en'
        printf -v "$_out_found" '%s' "$unpack_root/"'terminals and dungeons/entrance'
    elif [ -d "$unpack_root/"'donjons et terminaux/entree' ]; then
        printf -v "$_out_lang" '%s' 'fr'
        printf -v "$_out_found" '%s' "$unpack_root/"'donjons et terminaux/entree'
    elif [ -d "$unpack_root/"'terminaux et donjons/entree' ]; then
        printf -v "$_out_lang" '%s' 'fr'
        printf -v "$_out_found" '%s' "$unpack_root/"'terminaux et donjons/entree'
    else
        return 1
    fi
    return 0
}

bashcrawl_remap_saved_pwd() {
    local target_pwd="$1"
    local current_entrada="$2"
    local _out_var="$3"
    local remapped="$target_pwd"
    case "$target_pwd" in
        */'terminales y mazmorras'/'entrada'|*/'bashcrawl'/'entrada'|*/'dungeons and terminals'/'entrance'|*/'terminals and dungeons'/'entrance'|*/'donjons et terminaux'/'entree'|*/'terminaux et donjons'/'entree')
            remapped="$current_entrada"
            ;;
        */'terminales y mazmorras'/'entrada'/*)
            remapped="$current_entrada/${target_pwd#*/terminales y mazmorras/entrada/}"
            ;;
        */'bashcrawl'/'entrada'/*)
            remapped="$current_entrada/${target_pwd#*/bashcrawl/entrada/}"
            ;;
        */'dungeons and terminals'/'entrance'/*)
            remapped="$current_entrada/${target_pwd#*/dungeons and terminals/entrance/}"
            ;;
        */'terminals and dungeons'/'entrance'/*)
            remapped="$current_entrada/${target_pwd#*/terminals and dungeons/entrance/}"
            ;;
        */'donjons et terminaux'/'entree'/*)
            remapped="$current_entrada/${target_pwd#*/donjons et terminaux/entree/}"
            ;;
        */'terminaux et donjons'/'entree'/*)
            remapped="$current_entrada/${target_pwd#*/terminaux et donjons/entree/}"
            ;;
    esac
    printf -v "$_out_var" '%s' "$remapped"
}

bashcrawl_load_easy_locale_names() {
    local lang="${1:-es}"
    case "$lang" in
        en)
            ez_trampa='trap.txt'; ez_refugio='shelter'; ez_pasillo='corridor'; ez_sala_vacia='empty_room'
            ez_cofre_out='chest_treasure.txt'; ez_galeria='gallery'; ez_cuadro='painting.txt'; ez_llave='key.txt'
            ez_secreto='secret'; ez_clave='password.txt'; ez_firma_name='signature.txt'; ez_victoria='victory.txt'; ez_sig_pat='*was*here*'
            ;;
        fr)
            ez_trampa='piege.txt'; ez_refugio='refuge'; ez_pasillo='couloir'; ez_sala_vacia='salle_vide'
            ez_cofre_out='tresor_coffre.txt'; ez_galeria='galerie'; ez_cuadro='tableau.txt'; ez_llave='cle.txt'
            ez_secreto='secret'; ez_clave='mot_de_passe.txt'; ez_firma_name='signature.txt'; ez_victoria='victoire.txt'; ez_sig_pat='*tait*ici*'
            ;;
        *)
            ez_trampa='trampa.txt'; ez_refugio='refugio'; ez_pasillo='pasillo'; ez_sala_vacia='sala_vacia'
            ez_cofre_out='tesoro_cofre.txt'; ez_galeria='galeria'; ez_cuadro='cuadro.txt'; ez_llave='llave.txt'
            ez_secreto='secreto'; ez_clave='clave.txt'; ez_firma_name='firma.txt'; ez_victoria='victoria.txt'; ez_sig_pat='*estuvo*aqu*'
            ;;
    esac
}

bashcrawl_load_hard_locale_names() {
    local lang="${1:-es}"
    case "$lang" in
        en)
            d_sot='cellar'; d_arm='armoury'; d_cam='chamber'
            d_cap='chapel'; d_pat='courtyard'; d_avi='aviary'; d_sal='hall'; d_bib='library'
            d_bov='vault'; d_for='stronghold'; d_viv='nursery'; d_lab='lab'
            d_gri='.rift'; d_are='arena'; d_fos='pit'; d_agu='spire'; d_ent='mezzanine'; d_asc='.lift'; d_sat='.satellite'
            f_l1='loot_1.txt'; f_l2='loot_2.txt'; f_l3='loot_3.txt'; f_l4='loot_4.txt'
            f_mural='wall_message.txt'; f_bomba='bomb.txt'; f_nota='note'; f_pedazos='pieces'; f_despojos='carcass'
            f_orbe2='orb2'; f_orbe3='orb3'; f_pocion='potion'; f_tambor='drum'; f_mago='dark-mage'; f_fin='end'
            f_armadura='armour'; f_robot_win='spell'; f_robot_dead='corpse'; f_pinguino_fed='.penguin_fed'
            i_harapos='rags'; i_pescado='fish'; i_cristal='crystal'; i_armadura='armour'
            sig_pat='*was*here*'
            ;;
        fr)
            d_sot='cave'; d_arm='armurerie'; d_cam='chambre'
            d_cap='chapelle'; d_pat='cour'; d_avi='voliere'; d_sal='salon'; d_bib='bibliotheque'
            d_bov='voute'; d_for='forteresse'; d_viv='serre'; d_lab='laboratoire'
            d_gri='.faille'; d_are='arene'; d_fos='fosse'; d_agu='fleche'; d_ent='mezzanine'; d_asc='.ascenseur'; d_sat='.satellite'
            f_l1='butin_1.txt'; f_l2='butin_2.txt'; f_l3='butin_3.txt'; f_l4='butin_4.txt'
            f_mural='message_mur.txt'; f_bomba='bombe.txt'; f_nota='note'; f_pedazos='morceaux'; f_despojos='depouilles'
            f_orbe2='orbe2'; f_orbe3='orbe3'; f_pocion='potion'; f_tambor='tambour'; f_mago='mage-noir'; f_fin='fin'
            f_armadura='armure'; f_robot_win='sort'; f_robot_dead='cadavre'; f_pinguino_fed='.pingouin_nourri'
            i_harapos='haillons'; i_pescado='poisson'; i_cristal='cristal'; i_armadura='armure'
            sig_pat='*tait*ici*'
            ;;
        *)
            d_sot='sotano'; d_arm='armeria'; d_cam='camara'
            d_cap='capilla'; d_pat='patio'; d_avi='aviario'; d_sal='salon'; d_bib='biblioteca'
            d_bov='boveda'; d_for='fortaleza'; d_viv='vivero'; d_lab='laboratorio'
            d_gri='.grieta'; d_are='arena'; d_fos='foso'; d_agu='aguja'; d_ent='entresuelo'; d_asc='.ascensor'; d_sat='.satelite'
            f_l1='loot_1.txt'; f_l2='loot_2.txt'; f_l3='loot_3.txt'; f_l4='loot_4.txt'
            f_mural='mensaje_pared.txt'; f_bomba='bomba.txt'; f_nota='nota'; f_pedazos='pedazos'; f_despojos='despojos'
            f_orbe2='orbe2'; f_orbe3='orbe3'; f_pocion='pocion'; f_tambor='tambor'; f_mago='mago-oscuro'; f_fin='fin'
            f_armadura='armadura'; f_robot_win='hechizo'; f_robot_dead='cadaver'; f_pinguino_fed='.pinguino_alimentado'
            i_harapos='harapos'; i_pescado='pescado'; i_cristal='cristal'; i_armadura='armadura'
            sig_pat='*estuvo*aqu*'
            ;;
    esac
}
